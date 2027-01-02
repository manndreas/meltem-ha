/**
 * `custom:meltem-filter-maintenance-card` — Standalone resident-facing filter
 * replacement countdown, DIN 1946-6 half-year check reminders, heating-season
 * hints, detected filter-change history, and curated Meltem filters & shop
 * reference guide for Meltem Modbus.
 */

import "../../components/tooltip.ts";

import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";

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
  UnitSeriesKind,
} from "../../generated/ws_types.ts";
import { bindDialogLightDismiss, MV_DIALOG_SHELL_STYLES } from "../../shared/dialog_helper.ts";
import {
  cleanEntityId,
  formatInteger,
  formatPercent,
  isFiniteNumber,
  ownGet,
  ownSet,
  safeDomId,
} from "../../shared/format.ts";
import { WS_COMMANDS } from "../../shared/ws_commands.ts";
import { MV_DIALOG_STYLES } from "../../styles/card_patterns.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_SEGMENTED_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import { showToast } from "../../toast.ts";
import type { HassWebSocketMessage } from "../../types.ts";
import { cleanConfigString, cleanOptionalBoolean, MeltemWidgetCard } from "../base_card.ts";
import {
  renderAlertRow,
  renderCardChromeState,
  renderCardHeader,
  renderDismissibleErrorBox,
  renderEmptyState,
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
  focusShadowElement,
  handleRovingTabKeydown,
  handleSpaLinkClick,
  normalizeCardLocale,
  resolveRoomHref,
  tCard,
} from "../shared.ts";
import {
  type FilterSummaryCounts,
  type FilterUrgencyKind,
  filterBadgeTone,
  filterBarPercent,
  filterUrgency,
  findSeriesGuide,
  formatEstimatedDueDate,
  formatFilterChangeDate,
  formatOperatingHoursYears,
  formatReferenceKitArticles,
  hasMixedFilterProfiles,
  isSafeMeltemShopUrl,
  listAcknowledgeableCheckUnits,
  shortSeriesLabel,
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
  readonly entityId: string | undefined;
  readonly exactKey: "filter_hours" | "filter_motor_hours";
  readonly exactVar: "op" | "fan";
  readonly yearsKey: "filter_hours_years" | "filter_motor_hours_years";
}

interface RowStatusSpec {
  readonly primary: string;
  readonly secondary: string | null;
  readonly accessibleText: string;
}

const _DEFAULT_CHECK_THRESHOLD_DAYS = 182;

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

function _finiteNonNegativeHours(hours: number | null | undefined): number | null {
  if (!isFiniteNumber(hours) || hours < 0) return null;
  return hours;
}

function _isCustomCheckThreshold(days: number | null | undefined): days is number {
  return isFiniteNumber(days) && days > 0 && Math.round(days) !== _DEFAULT_CHECK_THRESHOLD_DAYS;
}

export class MeltemFilterMaintenanceCard extends MeltemWidgetCard<
  FilterMaintenanceCardConfig,
  FilterMaintenancePayload
> {
  protected static override _meta = cardMeta("meltem-filter-maintenance-card");

  static override properties: PropertyDeclarations = {
    ...MeltemWidgetCard.properties,
    _ackBusyUnits: { state: true },
    _bulkAckBusy: { state: true },
    _optimisticAckUnits: { state: true },
    _openHistoryUnits: { state: true },
    _rowErrors: { state: true },
    _guideOpen: { state: true },
    _selectedGuideSeries: { state: true },
    _statusAnnouncement: { state: true },
  };

  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_CHIP_STYLES,
    MV_BUTTON_STYLES,
    MV_SEGMENTED_STYLES,
    MV_DIALOG_STYLES,
    MV_DIALOG_SHELL_STYLES,
    FILTER_MAINTENANCE_CARD_STYLES,
  ];

  declare private _ackBusyUnits: ReadonlySet<string>;
  declare private _bulkAckBusy: boolean;
  declare private _optimisticAckUnits: ReadonlySet<string>;
  declare private _openHistoryUnits: ReadonlySet<string>;
  declare private _rowErrors: Readonly<Record<string, string>>;
  declare private _guideOpen: boolean;
  declare private _selectedGuideSeries: UnitSeriesKind | null;
  declare private _statusAnnouncement: string;

  private readonly _instanceId = ++_cardInstanceSeq;
  private _boundGuideDialog: HTMLDialogElement | null = null;
  private _unbindGuideLightDismiss: (() => void) | null = null;
  private _bulkAckGen = 0;

  constructor() {
    super({
      subscribeType: WS_COMMANDS.subscribeFilterMaintenance,
      fallbackType: WS_COMMANDS.filterMaintenance,
      initialConfig: {},
    });
    this._ackBusyUnits = new Set();
    this._bulkAckBusy = false;
    this._optimisticAckUnits = new Set();
    this._openHistoryUnits = new Set();
    this._rowErrors = {};
    this._guideOpen = false;
    this._selectedGuideSeries = null;
    this._statusAnnouncement = "";
  }

  public override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._bulkAckGen += 1;
    this._bulkAckBusy = false;
    this._detachGuideLightDismiss();
    this._closeGuideDialog(false);
  }

  private _detachGuideLightDismiss(): void {
    this._unbindGuideLightDismiss?.();
    this._unbindGuideLightDismiss = null;
    this._boundGuideDialog = null;
  }

  private _syncGuideLightDismiss(dialog: HTMLDialogElement | null): void {
    if (dialog === this._boundGuideDialog) return;
    this._detachGuideLightDismiss();
    if (!dialog) return;
    this._boundGuideDialog = dialog;
    this._unbindGuideLightDismiss = bindDialogLightDismiss(
      dialog,
      () => this._closeGuideDialog(true),
      { manageAttribute: false },
    );
  }

  protected override updated(): void {
    const dialog =
      this.shadowRoot?.querySelector<HTMLDialogElement>("dialog.fm-guide-dialog") ?? null;
    this._syncGuideLightDismiss(dialog);
    if (dialog) {
      if (this._guideOpen && !dialog.open && dialog.isConnected) {
        dialog.showModal();
        this.shadowRoot?.querySelector<HTMLButtonElement>(".fm-guide-dialog-close")?.focus();
      } else if (!this._guideOpen && dialog.open) {
        dialog.close();
      }
    }
  }

  private _openGuideDialog(): void {
    this._guideOpen = true;
  }

  private _closeGuideDialog(restoreFocus = false): void {
    const dialog = this.shadowRoot?.querySelector<HTMLDialogElement>("dialog.fm-guide-dialog");
    if (dialog?.open) {
      dialog.close();
    }
    this._guideOpen = false;
    if (restoreFocus) {
      focusShadowElement(this, ".fm-guide-trigger");
    }
  }

  private _onGuideDialogClose(): void {
    const dialog = this.shadowRoot?.querySelector<HTMLDialogElement>("dialog.fm-guide-dialog");
    if (dialog) {
      dialog.returnValue = "";
    }
    const wasOpen = this._guideOpen;
    this._guideOpen = false;
    if (wasOpen) {
      focusShadowElement(this, ".fm-guide-trigger");
    }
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

  protected override _onPayload(payload: FilterMaintenancePayload): void {
    const byKey = new Map(payload.filters.map((item) => [item.unit_key, item]));

    if (this._optimisticAckUnits.size > 0) {
      const nextAck = new Set(this._optimisticAckUnits);
      let changed = false;
      for (const unitKey of this._optimisticAckUnits) {
        const item = byKey.get(unitKey);
        if (!item || item.check_recommended === false || item.check_acknowledged === true) {
          nextAck.delete(unitKey);
          changed = true;
        }
      }
      if (changed) {
        this._optimisticAckUnits = nextAck;
      }
    }

    if (this._openHistoryUnits.size > 0) {
      const nextOpen = new Set<string>();
      let changed = false;
      for (const unitKey of this._openHistoryUnits) {
        const item = byKey.get(unitKey);
        if (item && item.history.length >= 2) {
          nextOpen.add(unitKey);
        } else {
          changed = true;
        }
      }
      if (changed) {
        this._openHistoryUnits = nextOpen;
      }
    }

    const errorKeys = Object.keys(this._rowErrors);
    if (errorKeys.length > 0) {
      let changed = false;
      const nextErrors: Record<string, string> = {};
      for (const key of errorKeys) {
        if (byKey.has(key)) {
          ownSet(nextErrors, key, this._rowErrors[key]);
        } else {
          changed = true;
        }
      }
      if (changed) {
        this._rowErrors = nextErrors;
      }
    }

    if (payload.reference_guides.length === 0) {
      this._closeGuideDialog(false);
    }
    if (
      this._selectedGuideSeries !== null &&
      !findSeriesGuide(payload.reference_guides, this._selectedGuideSeries)
    ) {
      this._selectedGuideSeries = null;
    }
  }

  private _t(key: FilterMaintenanceCardI18nKey, vars?: Record<string, string | number>): string {
    return tCard(FILTER_MAINTENANCE_CARD_I18N, this._lang(), key, vars);
  }

  private _common(key: CommonUiI18nKey, vars?: Record<string, string | number>): string {
    return tCard(COMMON_UI_I18N, this._lang(), key, vars);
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

  private _setRowError(unitKey: string, message: string | null): void {
    if (message === null) {
      if (!Object.hasOwn(this._rowErrors, unitKey)) return;
      const next = { ...this._rowErrors };
      delete next[unitKey];
      this._rowErrors = next;
      return;
    }
    const next = { ...this._rowErrors };
    ownSet(next, unitKey, message);
    this._rowErrors = next;
  }

  private _toggleHistory(unitKey: string): void {
    const next = new Set(this._openHistoryUnits);
    if (next.has(unitKey)) {
      next.delete(unitKey);
    } else {
      next.add(unitKey);
    }
    this._openHistoryUnits = next;
  }

  private _selectGuideSeries(series: UnitSeriesKind): void {
    if (this._selectedGuideSeries !== series) {
      this._selectedGuideSeries = series;
    }
  }

  private _handleGuideTabKeydown(
    ev: KeyboardEvent,
    guides: readonly FilterReferenceGuidePayload[],
    activeSeries: UnitSeriesKind,
  ): void {
    if (guides.length < 2) return;
    handleRovingTabKeydown(
      ev,
      guides.map((g) => g.series),
      activeSeries,
      (nextSeries) => {
        this._selectGuideSeries(nextSeries);
        focusShadowElement(this, `#fm-${this._instanceId}-guide-tab-${nextSeries}`);
      },
      { dirElement: this },
    );
  }

  private async _handleAcknowledgeCheck(
    item: FilterMaintenanceItemPayload,
    data: FilterMaintenancePayload,
  ): Promise<void> {
    if (this._bulkAckBusy || this._ackBusyUnits.has(item.unit_key)) return;
    const hass = this._widget.hass;
    const lang = this._lang();
    if (typeof hass?.callWS !== "function") {
      const errorText = this._t("filter_check_ack_error", {
        reason: this._common("unavailable"),
      });
      this._setRowError(item.unit_key, errorText);
      showToast(errorText, { host: this, kind: "error", lang });
      return;
    }

    this._setRowError(item.unit_key, null);
    this._setAckBusy(item.unit_key, true);
    try {
      const msg: HassWebSocketMessage = {
        type: WS_COMMANDS.acknowledgeFilterCheck,
        unit: item.unit_key,
        language: lang,
      };
      const entryId = data.entry_id?.trim();
      if (entryId) msg.entry_id = entryId;

      await hass.callWS(msg);
      if (!this.isConnected) return;

      const nextAck = new Set(this._optimisticAckUnits);
      nextAck.add(item.unit_key);
      this._optimisticAckUnits = nextAck;

      const unitName = item.name.trim() || item.unit_key;
      const toastText = this._t("filter_check_ack_toast", { unit: unitName });
      this._statusAnnouncement = toastText;
      showToast(toastText, { host: this, kind: "success", lang });

      if (!this._widget.isSubscribed) {
        void this._widget.refresh();
      }
    } catch (err: unknown) {
      if (!this.isConnected) return;
      const reason = extractHaErrorMessage(err, undefined, this._lang());
      const errorText = this._t("filter_check_ack_error", { reason });
      this._setRowError(item.unit_key, errorText);
      showToast(errorText, { host: this, kind: "error", lang: this._lang() });
    } finally {
      if (this.isConnected) {
        this._setAckBusy(item.unit_key, false);
      }
    }
  }

  private async _handleAcknowledgeAllChecks(
    items: readonly FilterMaintenanceItemPayload[],
    data: FilterMaintenancePayload,
  ): Promise<void> {
    if (this._bulkAckBusy || this._ackBusyUnits.size > 0 || items.length === 0) return;
    const hass = this._widget.hass;
    const lang = this._lang();
    if (typeof hass?.callWS !== "function") {
      const errorText = this._t("filter_check_ack_error", {
        reason: this._common("unavailable"),
      });
      this._setRowError(items[0].unit_key, errorText);
      showToast(errorText, { host: this, kind: "error", lang });
      return;
    }

    const gen = ++this._bulkAckGen;
    this._bulkAckBusy = true;
    const entryId = data.entry_id?.trim();
    let succeeded = 0;
    let failed = 0;
    let firstError: string | null = null;

    try {
      for (const item of items) {
        if (gen !== this._bulkAckGen || !this.isConnected) return;
        if (this._optimisticAckUnits.has(item.unit_key)) continue;

        this._setRowError(item.unit_key, null);
        this._setAckBusy(item.unit_key, true);
        try {
          const msg: HassWebSocketMessage = {
            type: WS_COMMANDS.acknowledgeFilterCheck,
            unit: item.unit_key,
            language: lang,
          };
          if (entryId) msg.entry_id = entryId;
          await hass.callWS(msg);
          if (gen !== this._bulkAckGen || !this.isConnected) return;
          const nextAck = new Set(this._optimisticAckUnits);
          nextAck.add(item.unit_key);
          this._optimisticAckUnits = nextAck;
          succeeded += 1;
        } catch (err: unknown) {
          if (gen !== this._bulkAckGen || !this.isConnected) return;
          const reason = extractHaErrorMessage(err, undefined, this._lang());
          const errorText = this._t("filter_check_ack_error", { reason });
          this._setRowError(item.unit_key, errorText);
          firstError ??= errorText;
          failed += 1;
        } finally {
          if (this.isConnected) {
            this._setAckBusy(item.unit_key, false);
          }
        }
      }

      if (gen !== this._bulkAckGen || !this.isConnected) return;
      const isDe = normalizeCardLocale(lang) === "de";
      const totalAttempted = succeeded + failed;
      if (succeeded > 0 && failed === 0) {
        const msg = isDe
          ? `${formatInteger(succeeded, lang)} Filterprüfungen bestätigt`
          : `Marked ${formatInteger(succeeded, lang)} filter checks`;
        this._statusAnnouncement = msg;
        showToast(msg, { host: this, kind: "success", lang });
      } else if (succeeded > 0 && failed > 0) {
        const msg = isDe
          ? `${formatInteger(succeeded, lang)} von ${formatInteger(totalAttempted, lang)} Filterprüfungen bestätigt (${formatInteger(failed, lang)} fehlgeschlagen)`
          : `Marked ${formatInteger(succeeded, lang)} of ${formatInteger(totalAttempted, lang)} filter checks (${formatInteger(failed, lang)} failed)`;
        this._statusAnnouncement = msg;
        showToast(msg, { host: this, kind: "warning", lang });
      } else if (firstError) {
        showToast(firstError, { host: this, kind: "error", lang });
      }

      if (!this._widget.isSubscribed && succeeded > 0) {
        void this._widget.refresh();
      }
    } finally {
      if (gen === this._bulkAckGen && this.isConnected) {
        this._bulkAckBusy = false;
      }
    }
  }

  private _resolveHeaderBadge(
    summary: FilterSummaryCounts,
    gatewayOffline: boolean,
  ): HeaderBadgeSpec {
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
    if (gatewayOffline && summary.total > 0) {
      return {
        tone: "neutral",
        icon: "mdi:lan-disconnect",
        text: this._common("gateway_offline"),
      };
    }
    const missing = summary.unavailable + summary.unknown + summary.initializing;
    if (missing === summary.total) {
      if (summary.unavailable === 0 && summary.initializing > 0) {
        return {
          tone: "neutral",
          icon: "mdi:progress-clock",
          text: this._common("initializing"),
        };
      }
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

  private _renderHeader(
    summary: FilterSummaryCounts,
    gatewayOffline: boolean,
  ): TemplateResult | typeof nothing {
    if (this._config.show_header === false) return nothing;
    const badge = this._resolveHeaderBadge(summary, gatewayOffline);
    return renderCardHeader({
      icon: "mdi:air-filter",
      badgeTone: filterBadgeTone(summary, gatewayOffline),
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
    gatewayOffline: boolean,
  ): RowStatusSpec {
    if (urgency === "due") {
      const text = this._t("filter_due");
      return { primary: text, secondary: null, accessibleText: text };
    }
    if (urgency === "initializing") {
      const text = this._common("initializing");
      return { primary: text, secondary: null, accessibleText: text };
    }
    if (urgency === "unavailable" || urgency === "unknown") {
      if (gatewayOffline) {
        return {
          primary: "—",
          secondary: null,
          accessibleText: this._common("gateway_offline"),
        };
      }
      const text = this._common(urgency === "unavailable" ? "unavailable" : "unknown");
      return { primary: text, secondary: null, accessibleText: text };
    }
    const baseStatus = this._t("filter_days_left", {
      days: formatInteger(item.days_until_filter_change, lang),
    });
    const estDate = formatEstimatedDueDate(item.days_until_filter_change, nowMs, lang);
    const dueDate = estDate ? this._t("filter_due_date", { date: estDate }) : null;
    const fullText = dueDate ? `${baseStatus} · ${dueDate}` : baseStatus;
    if (urgency === "soon") {
      return { primary: fullText, secondary: null, accessibleText: fullText };
    }
    return {
      primary: baseStatus,
      secondary: dueDate,
      accessibleText: fullText,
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

    const isMuted =
      urgency === "initializing" || urgency === "unavailable" || urgency === "unknown";
    const readoutCls = isMuted
      ? "fm-status-readout is-muted fm-filter-status"
      : "fm-status-readout fm-filter-status";
    const readoutContent = isMuted
      ? status.primary === "—" && status.accessibleText !== "—"
        ? html`
            <span class="fm-status-secondary">
              <span aria-hidden="true">${status.primary}</span>
              ${!targetEntity ? html`<span class="mv-sr-only">${status.accessibleText}</span>` : nothing}
            </span>
          `
        : urgency === "initializing"
          ? html`
              <ha-icon
                icon="mdi:progress-clock"
                aria-hidden="true"
                style="--mdc-icon-size:14px;align-self:center;color:var(--mv-subtle-muted)"
              ></ha-icon>
              <span class="fm-status-secondary">${status.primary}</span>
            `
          : html`<span class="fm-status-secondary">${status.primary}</span>`
      : status.secondary
        ? html`<span class="fm-status-inner"><span class="fm-status-primary">${status.primary}</span><span class="fm-status-sep"> · </span><span class="fm-status-secondary">${status.secondary}</span></span>`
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
  ): TemplateResult | null {
    if (spec.hours === null) return null;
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
          <span class="fm-meta-link-text">${displayText}</span>
        </button>
      `;
    }
    return html`<span class="fm-meta-static" title=${title}>${displayText}</span>`;
  }

  private _renderLastChangeMeta(
    item: FilterMaintenanceItemPayload,
    unitLabel: string,
    lang: string,
  ): TemplateResult | null {
    const formattedDate = formatFilterChangeDate(item.last_changed_at, lang);
    if (!formattedDate) return null;
    const dateText = this._t("filter_last_changed", { date: formattedDate });
    const entityId = cleanEntityId(item.last_change_entity_id);
    if (entityId) {
      return html`
        <button
          type="button"
          class="fm-meta-link"
          aria-label=${unitLabel ? `${unitLabel}: ${dateText}` : nothing}
          @click=${() => dispatchMoreInfo(this, entityId)}
        >
          <span class="fm-meta-link-text">${dateText}</span>
        </button>
      `;
    }
    return html`<span class="fm-meta-static">${dateText}</span>`;
  }

  private _renderHistoryEntry(entry: FilterHistoryEntryPayload, lang: string): TemplateResult {
    const dateLabel = formatFilterChangeDate(entry.changed_at, lang) ?? entry.changed_at;
    const hasJump =
      isFiniteNumber(entry.previous_remaining_days) && isFiniteNumber(entry.new_remaining_days);
    const jumpText = hasJump
      ? this._t("filter_history_days_jump", {
          prev: formatInteger(entry.previous_remaining_days, lang),
          next: formatInteger(entry.new_remaining_days, lang),
        })
      : "";

    return html`
      <li class="fm-history-item">
        <span class="fm-history-date">${dateLabel}</span>
        ${jumpText ? html`<span class="fm-history-jump">${jumpText}</span>` : nothing}
      </li>
    `;
  }

  private _renderCheckBanner(
    data: FilterMaintenancePayload,
    lang: string,
    ackableUnits: readonly FilterMaintenanceItemPayload[],
  ): TemplateResult {
    const isCustom = _isCustomCheckThreshold(data.check_threshold_days);
    const labelText = isCustom
      ? this._t("filter_check_custom_badge", {
          days: formatInteger(data.check_threshold_days, lang),
        })
      : this._t("filter_check_badge");
    const tipText = isCustom
      ? this._t("filter_check_custom_hint", {
          days: formatInteger(data.check_threshold_days, lang),
        })
      : this._t("filter_check_hint");
    const showBulkAck = data.can_manage && ackableUnits.length >= 2;
    const bulkCountText = formatInteger(ackableUnits.length, lang);
    const bulkLabel =
      normalizeCardLocale(lang) === "de"
        ? `Alle bestätigen (${bulkCountText})`
        : `Mark all checked (${bulkCountText})`;

    return html`
      <div class="fm-check-banner">
        <ha-icon
          class="fm-check-banner-icon"
          icon="mdi:information-outline"
          aria-hidden="true"
        ></ha-icon>
        <span class="fm-check-banner-label">${labelText}</span>
        <mv-tooltip
          .text=${tipText}
          .label=${this._t("filter_check_tooltip_aria")}
        ></mv-tooltip>
        ${
          showBulkAck
            ? html`
                <button
                  type="button"
                  class="mv-btn-tonal fm-ack-all-btn"
                  ?disabled=${this._bulkAckBusy || this._ackBusyUnits.size > 0}
                  aria-busy=${this._bulkAckBusy ? "true" : nothing}
                  @click=${() => void this._handleAcknowledgeAllChecks(ackableUnits, data)}
                >
                  <ha-icon icon="mdi:check-all" aria-hidden="true"></ha-icon>
                  <span>${this._bulkAckBusy ? this._t("filter_check_ack_busy") : bulkLabel}</span>
                </button>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderFilterRow(
    item: FilterMaintenanceItemPayload,
    data: FilterMaintenancePayload,
    nowMs: number,
    showProfile: boolean,
  ): TemplateResult {
    const lang = this._lang();
    const gatewayOffline = data.gateway_connected === false;
    const urgency = filterUrgency(item, gatewayOffline);
    const pct = filterBarPercent(item);
    const status = this._buildRowStatus(item, urgency, nowMs, lang, gatewayOffline);
    const daysEntityId = cleanEntityId(item.days_entity_id);
    const filterEntityId = cleanEntityId(item.filter_entity_id);
    const opEntityId = cleanEntityId(item.operating_hours_entity_id);
    const fanEntityId = cleanEntityId(item.fan_motor_hours_entity_id);
    const targetEntity = daysEntityId ?? filterEntityId;
    const fallbackNameEntity = targetEntity ?? opEntityId ?? fanEntityId;
    const opHours = _finiteNonNegativeHours(item.operating_hours);
    const fanHours = _finiteNonNegativeHours(item.fan_motor_hours);
    const unitLabel = item.name.trim();
    const profileLabel = showProfile ? shortSeriesLabel(item) : "";

    const isOptimisticallyAcked = this._optimisticAckUnits.has(item.unit_key);
    const isAcknowledged = item.check_acknowledged === true || isOptimisticallyAcked;
    const showCheckAction =
      item.check_recommended === true && !isOptimisticallyAcked && urgency !== "due";
    const showCheckedBadge = isAcknowledged && !showCheckAction && urgency !== "due";
    const showHeatingTip = item.heating_season_hint === true && urgency !== "due";
    const ackBusy = this._ackBusyUnits.has(item.unit_key);

    const textMetaNodes: TemplateResult[] = [];
    if (profileLabel) {
      textMetaNodes.push(html`<span class="fm-profile-tag">${profileLabel}</span>`);
    }
    const opMeta = this._renderHoursMeta(
      {
        hours: opHours,
        entityId: opEntityId,
        exactKey: "filter_hours",
        exactVar: "op",
        yearsKey: "filter_hours_years",
      },
      unitLabel,
      lang,
    );
    if (opMeta) textMetaNodes.push(opMeta);
    const fanMeta = this._renderHoursMeta(
      {
        hours: fanHours,
        entityId: fanEntityId,
        exactKey: "filter_motor_hours",
        exactVar: "fan",
        yearsKey: "filter_motor_hours_years",
      },
      unitLabel,
      lang,
    );
    if (fanMeta) textMetaNodes.push(fanMeta);
    const lastChangeMeta = this._renderLastChangeMeta(item, unitLabel, lang);
    if (lastChangeMeta) textMetaNodes.push(lastChangeMeta);

    const showHistoryToggle = item.history.length >= 2;
    const isHistoryOpen = showHistoryToggle && this._openHistoryUnits.has(item.unit_key);
    const historyPanelId = `fm-${this._instanceId}-hist-${safeDomId(item.unit_key)}`;
    const hasMetaActions = showCheckAction || showCheckedBadge || showHistoryToggle;
    const hasMetaRow = textMetaNodes.length > 0 || hasMetaActions;
    const ackAriaLabel = unitLabel
      ? this._t("filter_check_ack_aria", { unit: unitLabel })
      : this._t("filter_check_ack_btn");

    const canNav = canNavigateRoom(item.navigation_path, this._config.room_navigation_enabled);
    const nameText = html`<span class="fm-filter-name-text">${item.name}</span>`;
    const barAriaLabel = unitLabel
      ? pct !== null
        ? this._t("filter_bar_aria", { unit: unitLabel, pct: formatPercent(pct, 0, lang) })
        : `${unitLabel}: ${this._t("title")}`
      : this._t("title");

    const rowError = Object.hasOwn(this._rowErrors, item.unit_key)
      ? this._rowErrors[item.unit_key]
      : null;
    const rowErrorContent = rowError
      ? renderDismissibleErrorBox(
          rowError,
          this._common("close"),
          () => this._setRowError(item.unit_key, null),
          null,
        )
      : nothing;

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
          ${this._renderRowStatusControl(urgency, status, targetEntity ?? null, unitLabel)}
        </div>
        <div
          class="fm-bar-track ${urgency === "due" ? "is-due" : ""}"
          role="progressbar"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow=${pct ?? nothing}
          aria-valuetext=${status.accessibleText}
          aria-label=${barAriaLabel}
        >
          <div class="fm-bar-fill ${urgency}" style="width: ${pct ?? 0}%"></div>
        </div>
        ${
          hasMetaRow
            ? html`
                <div class="fm-meta-row">
                  ${
                    textMetaNodes.length > 0
                      ? html`
                          <div class="fm-meta-items">
                            ${textMetaNodes.map(
                              (node, idx) =>
                                html`${idx > 0 ? html`<span class="fm-meta-sep" aria-hidden="true">·</span>` : nothing}${node}`,
                            )}
                          </div>
                        `
                      : nothing
                  }
                  ${
                    hasMetaActions
                      ? html`
                          <div class="fm-meta-actions">
                            ${
                              showCheckAction
                                ? data.can_manage
                                  ? html`
                                      <button
                                        type="button"
                                        class="mv-btn-tonal fm-ack-btn"
                                        ?disabled=${ackBusy || this._bulkAckBusy}
                                        aria-busy=${ackBusy ? "true" : nothing}
                                        aria-label=${ackAriaLabel}
                                        @click=${() => void this._handleAcknowledgeCheck(item, data)}
                                      >
                                        <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
                                        <span>${ackBusy ? this._t("filter_check_ack_busy") : this._t("filter_check_ack_btn")}</span>
                                      </button>
                                    `
                                  : html`
                                      <span class="mv-chip is-compact is-info fm-check-pill">
                                        <ha-icon
                                          icon="mdi:information-outline"
                                          aria-hidden="true"
                                        ></ha-icon>
                                        <span>${this._t("filter_check_pill_short")}</span>
                                      </span>
                                    `
                                : nothing
                            }
                            ${
                              showCheckedBadge
                                ? html`
                                    <span class="mv-chip is-compact is-ok fm-checked-pill">
                                      <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
                                      <span>${this._t("filter_check_acknowledged")}</span>
                                    </span>
                                  `
                                : nothing
                            }
                            ${
                              showHistoryToggle
                                ? html`
                                    <button
                                      type="button"
                                      class="fm-history-toggle"
                                      aria-expanded=${isHistoryOpen ? "true" : "false"}
                                      aria-controls=${historyPanelId}
                                      @click=${() => this._toggleHistory(item.unit_key)}
                                    >
                                      <span>${this._t("filter_history_toggle", { count: item.history.length })}</span>
                                      <ha-icon
                                        class=${isHistoryOpen ? "fm-history-chevron is-open" : "fm-history-chevron"}
                                        icon="mdi:chevron-down"
                                        aria-hidden="true"
                                      ></ha-icon>
                                    </button>
                                  `
                                : nothing
                            }
                          </div>
                        `
                      : nothing
                  }
                </div>
              `
            : nothing
        }
        ${
          isHistoryOpen
            ? html`
                <div id=${historyPanelId} class="fm-history-panel">
                  <div class="fm-history-heading">${this._t("filter_history_heading")}</div>
                  <ul class="fm-history-list">
                    ${item.history.map((entry) => this._renderHistoryEntry(entry, lang))}
                  </ul>
                </div>
              `
            : nothing
        }
        ${renderLiveRegion({
          content: rowErrorContent,
          role: "alert",
          politeness: "assertive",
          extraClass: "fm-row-error",
        })}
        ${
          showHeatingTip
            ? html`
                <p class="fm-season-tip">
                  <ha-icon icon="mdi:weather-sunset" aria-hidden="true"></ha-icon>
                  <span>${this._t("filter_heating_season_hint")}</span>
                </p>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderReferenceFilterItem(flt: FilterReferenceItemPayload): TemplateResult {
    const positionKey = ownGet(_POSITION_I18N, flt.position);
    const positionLabel = positionKey ? this._t(positionKey) : flt.position;
    const noteKey = ownGet(_NOTE_I18N, flt.note_key);
    const noteLabel = noteKey ? this._t(noteKey) : flt.note_key;
    const discColor =
      flt.end_disc_color === "turquoise" || flt.end_disc_color === "yellow"
        ? flt.end_disc_color
        : null;
    const discColorLabel =
      discColor === "turquoise"
        ? this._t("guide_disc_turquoise")
        : discColor === "yellow"
          ? this._t("guide_disc_yellow")
          : "";
    const safeShopUrl = isSafeMeltemShopUrl(flt.shop_url) ? flt.shop_url.trim() : null;
    const articleAria = `${this._t("guide_article_shop_aria", { article: flt.article_number })} (${this._common("opens_in_new_tab")})`;

    return html`
      <li class="fm-ref-filter-item">
        <div class="fm-ref-filter-head">
          <span class="fm-ref-filter-lead">
            ${
              safeShopUrl
                ? html`
                    <a
                      class="fm-article-link"
                      href=${safeShopUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label=${articleAria}
                    >
                      <code>${flt.article_number}</code>
                      <ha-icon
                        class="fm-article-link-icon"
                        icon="mdi:open-in-new"
                        aria-hidden="true"
                      ></ha-icon>
                    </a>
                  `
                : html`<code class="fm-article-code">${flt.article_number}</code>`
            }
            <span class="fm-ref-filter-type">${flt.filter_type}</span>
            <span class=${flt.standard ? "fm-ref-badge is-standard" : "fm-ref-badge"}>
              ${flt.standard ? this._t("guide_standard_badge") : this._t("guide_optional_badge")}
            </span>
          </span>
          <span class="fm-ref-pos">${positionLabel}</span>
        </div>
        <div class="fm-ref-filter-sub">
          <span class="fm-ref-filter-detail">${flt.filter_class} · ${noteLabel}</span>
          ${
            discColor
              ? html`
                  <span class="fm-disc-badge">
                    <span class="fm-disc-dot is-${discColor}" aria-hidden="true"></span>
                    <span>${this._t("guide_disc_label", { color: discColorLabel })}</span>
                  </span>
                `
              : nothing
          }
        </div>
      </li>
    `;
  }

  private _renderReferenceGuideFooter(
    guides: readonly FilterReferenceGuidePayload[],
  ): TemplateResult | typeof nothing {
    if (guides.length === 0) return nothing;
    return html`
      <div class="fm-guide-wrap">
        <button
          type="button"
          class="fm-guide-trigger"
          aria-haspopup="dialog"
          aria-expanded=${this._guideOpen ? "true" : "false"}
          @click=${() => this._openGuideDialog()}
        >
          <span class="fm-guide-trigger-start">
            <ha-icon
              class="fm-guide-icon"
              icon="mdi:book-open-variant-outline"
              aria-hidden="true"
            ></ha-icon>
            <span>${this._t("guide_toggle_title")}</span>
          </span>
          <ha-icon
            class="fm-guide-trigger-chevron"
            icon="mdi:chevron-right"
            aria-hidden="true"
          ></ha-icon>
        </button>
      </div>
    `;
  }

  private _renderReferenceGuideDialog(
    guides: readonly FilterReferenceGuidePayload[],
  ): TemplateResult | typeof nothing {
    if (guides.length === 0) return nothing;
    const activeGuide = findSeriesGuide(guides, this._selectedGuideSeries) ?? guides[0];
    const hasMultiple = guides.length > 1;
    const titleId = `fm-${this._instanceId}-guide-dialog-title`;
    const guidePanelId = `fm-${this._instanceId}-guide-panel`;
    const activeTabId = `fm-${this._instanceId}-guide-tab-${activeGuide.series}`;
    const safeSeriesShopUrl = isSafeMeltemShopUrl(activeGuide.shop_url)
      ? activeGuide.shop_url.trim()
      : null;
    const kitArticles = formatReferenceKitArticles(activeGuide);
    const hasAnyArticleLink = activeGuide.filters.some((f) => isSafeMeltemShopUrl(f.shop_url));

    return html`
      <dialog
        class="mv-dialog fm-guide-dialog"
        closedby="any"
        aria-labelledby=${this._guideOpen ? titleId : nothing}
        @close=${() => this._onGuideDialogClose()}
      >
        ${
          this._guideOpen
            ? html`
                <div class="mv-dialog-surface fm-guide-dialog-surface">
                  <div class="mv-dialog-header fm-guide-dialog-head">
                    <span class="fm-guide-dialog-title-row">
                      <ha-icon
                        class="fm-guide-icon"
                        icon="mdi:book-open-variant-outline"
                        aria-hidden="true"
                      ></ha-icon>
                      <h2 id=${titleId} class="mv-dialog-title fm-guide-dialog-title">
                        ${this._t("guide_toggle_title")}
                      </h2>
                    </span>
                    <button
                      type="button"
                      class="mv-icon-btn fm-guide-dialog-close"
                      aria-label=${this._common("close")}
                      title=${this._common("close")}
                      @click=${() => this._closeGuideDialog(true)}
                    >
                      <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
                    </button>
                  </div>

                  <div class="mv-dialog-body fm-guide-body">
                    <div class="fm-guide-topbar">
                      ${
                        hasMultiple
                          ? html`
                              <div
                                class="mv-segmented fm-guide-tabs"
                                role="tablist"
                                aria-label=${this._t("guide_series_tabs_aria")}
                                @keydown=${(ev: KeyboardEvent) =>
                                  this._handleGuideTabKeydown(ev, guides, activeGuide.series)}
                              >
                                ${guides.map((g) => {
                                  const selected = g.series === activeGuide.series;
                                  return html`
                                    <button
                                      type="button"
                                      role="tab"
                                      id=${`fm-${this._instanceId}-guide-tab-${g.series}`}
                                      class="mv-seg-btn fm-guide-tab"
                                      aria-selected=${selected ? "true" : "false"}
                                      aria-controls=${guidePanelId}
                                      tabindex=${selected ? "0" : "-1"}
                                      @click=${() => this._selectGuideSeries(g.series)}
                                    >
                                      <span>${g.series_label}</span>
                                    </button>
                                  `;
                                })}
                              </div>
                            `
                          : html`
                              <div class="fm-guide-subheading">
                                ${this._t("guide_filters_heading", { series: activeGuide.series_label })}
                              </div>
                            `
                      }
                      ${
                        safeSeriesShopUrl
                          ? html`
                              <a
                                class="fm-shop-link"
                                href=${safeSeriesShopUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <span>${this._t("guide_shop_series_link", { series: activeGuide.series_label })}</span>
                                <span class="mv-sr-only"> (${this._common("opens_in_new_tab")})</span>
                                <ha-icon
                                  class="fm-shop-link-icon"
                                  icon="mdi:open-in-new"
                                  aria-hidden="true"
                                ></ha-icon>
                              </a>
                            `
                          : nothing
                      }
                    </div>
                    <div
                      id=${guidePanelId}
                      class="fm-guide-panel"
                      role=${hasMultiple ? "tabpanel" : nothing}
                      aria-labelledby=${hasMultiple ? activeTabId : nothing}
                    >
                      ${
                        kitArticles || hasAnyArticleLink
                          ? html`
                              <div class="fm-guide-kit-bar">
                                ${
                                  kitArticles
                                    ? html`<span class="fm-guide-kit-text">${this._t("guide_kit_label", { articles: kitArticles })}</span>`
                                    : nothing
                                }
                                ${
                                  hasAnyArticleLink
                                    ? html`<span class="fm-guide-shop-hint">${this._t("guide_article_shop_hint")}</span>`
                                    : nothing
                                }
                              </div>
                            `
                          : nothing
                      }
                      <ul class="fm-ref-filter-list">
                        ${activeGuide.filters.map((flt) => this._renderReferenceFilterItem(flt))}
                      </ul>
                      <div class="fm-guide-section">
                        <div class="fm-guide-subheading">${this._t("guide_intervals_heading")}</div>
                        <ul class="fm-guide-bullets">
                          <li>${this._t("guide_interval_din")}</li>
                          <li>${this._t("guide_interval_max")}</li>
                          <li>${this._t("guide_interval_both")}</li>
                          <li>${this._t("guide_no_cleaning")}</li>
                          <li>${this._t("guide_safety_mains")}</li>
                          ${
                            activeGuide.flaps_block_when_powered
                              ? html`<li>${this._t("guide_safety_flaps_s")}</li>`
                              : nothing
                          }
                          <li>
                            ${this._t(
                              activeGuide.heat_exchanger_vacuum_allowed
                                ? "guide_plan_a_ii"
                                : "guide_plan_a_s",
                            )}
                          </li>
                          ${
                            activeGuide.legacy_soiling_monitor_possible
                              ? html`<li>${this._t("guide_legacy_soiling_s")}</li>`
                              : nothing
                          }
                        </ul>
                      </div>
                    </div>
                  </div>

                  <div class="mv-dialog-footer">
                    <button
                      type="button"
                      class="mv-btn-secondary"
                      @click=${() => this._closeGuideDialog(true)}
                    >
                      ${this._common("close")}
                    </button>
                  </div>
                </div>
              `
            : nothing
        }
      </dialog>
    `;
  }

  protected override render(): TemplateResult {
    const lang = this._lang();
    const { data, loading, error } = this._widget;
    const chrome = renderCardChromeState({
      loading,
      hasData: Boolean(data?.found),
      error,
      lang,
      skeletonHeights: [24, 54, 54],
      onRetry: this._widget.retry,
      emptyIcon: "mdi:air-filter",
      errorFirst: true,
    });
    if (chrome) return chrome;
    const resolvedData = data as FilterMaintenancePayload;

    if (resolvedData.filters.length === 0) {
      return html`
        <ha-card>
          ${
            this._config.show_header === false
              ? nothing
              : renderCardHeader({
                  icon: "mdi:air-filter",
                  badgeTone: "off",
                  title: this._t("title"),
                  heading: true,
                })
          }
          ${renderPostLoadErrorBanner(
            error,
            this._common("retry"),
            this._widget.retry,
            "fm-post-error",
          )}
          ${renderEmptyState(this._common("no_units"), "mdi:air-filter")}
        </ha-card>
      `;
    }

    const gatewayOffline = resolvedData.gateway_connected === false;
    const summary = summarizeFilters(
      resolvedData.filters,
      this._optimisticAckUnits,
      gatewayOffline,
    );
    const ackableCheckUnits = listAcknowledgeableCheckUnits(
      resolvedData.filters,
      this._optimisticAckUnits,
      gatewayOffline,
    );
    const showProfile = hasMixedFilterProfiles(resolvedData.filters);
    const nowMs = this._widget.serverNowMs(Date.now());
    const headerlessAlert =
      this._config.show_header === false && summary.total > 0
        ? gatewayOffline
          ? {
              severity: "warning" as const,
              icon: "mdi:lan-disconnect",
              title: this._common("gateway_offline"),
            }
          : summary.unavailable === 0 &&
              summary.initializing > 0 &&
              summary.initializing + summary.unknown === summary.total
            ? {
                severity: "info" as const,
                icon: "mdi:progress-clock",
                title: this._common("initializing"),
              }
            : summary.unavailable === summary.total
              ? {
                  severity: "warning" as const,
                  icon: "mdi:lan-disconnect",
                  title: this._common("unavailable"),
                }
              : null
        : null;

    return html`
      <ha-card>
        ${this._renderHeader(summary, gatewayOffline)}
        ${renderPostLoadErrorBanner(
          error,
          this._common("retry"),
          this._widget.retry,
          "fm-post-error",
        )}
        <div
          class="mv-alert-stack fm-offline-alert ${headerlessAlert ? "" : "is-empty"}"
          role="status"
          aria-live="polite"
        >
          ${headerlessAlert ? renderAlertRow(headerlessAlert) : nothing}
        </div>
        <div class="mv-sr-only" role="status" aria-live="polite" aria-atomic="true">
          ${this._statusAnnouncement}
        </div>
        ${summary.check > 0 ? this._renderCheckBanner(resolvedData, lang, ackableCheckUnits) : nothing}
        <div class="fm-filter-list" role="list">
          ${repeat(
            resolvedData.filters,
            (item) => item.unit_key,
            (item) => this._renderFilterRow(item, resolvedData, nowMs, showProfile),
          )}
        </div>
        ${this._renderReferenceGuideFooter(resolvedData.reference_guides)}
        ${this._renderReferenceGuideDialog(resolvedData.reference_guides)}
      </ha-card>
    `;
  }
}
