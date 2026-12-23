/**
 * `custom:meltem-health-maintenance-card` — Filter maintenance, gateway link,
 * and unit communication health cockpit for Meltem Modbus.
 */

import { html, LitElement, nothing, type TemplateResult } from "lit";

import { IntervalController } from "../../controllers/interval.ts";
import { WidgetDataController } from "../../controllers/widget_data.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import {
  type CardLocale,
  COMMON_UI_I18N,
  MAINTENANCE_CARD_I18N,
  type MaintenanceCardI18nKey,
} from "../../generated/card_i18n.ts";
import type {
  MaintenanceFilterItemPayload,
  MaintenanceGatewayPayload,
  MaintenanceOverviewPayload,
  MaintenanceUnitHealthPayload,
} from "../../generated/ws_types.ts";
import { formatDecimal, formatInteger, formatPercent } from "../../shared/format.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_CONFIRM_BAR_STYLES,
  MV_KPI_TILE_STYLES,
  MV_STATUS_TONE_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import { showToast } from "../../toast.ts";
import type { HomeAssistant } from "../../types.ts";
import {
  renderCardSkeleton,
  renderEmptyState,
  renderErrorBox,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta } from "../meta.ts";
import {
  callHaService,
  dispatchMoreInfo,
  navigateToLovelacePath,
  resolveCardLang,
  resolveCardLangKey,
  resolveNavigationPath,
  tCard,
} from "../shared.ts";
import {
  type BadgeTone,
  classifyReadGroup,
  type FilterUrgencyKind,
  filterBarPercent,
  filterUrgency,
  formatAgeSeconds,
  formatEstimatedDueDate,
  formatRelativeAge,
  formatShortDate,
  formatWriteKeyLabel,
  maintenanceCardTone,
  type OverallHealthKind,
  overallSystemHealth,
  partitionReadGroups,
  readGroupLabel,
  successRateTone,
  summarizeFilters,
  transportLabelKey,
  unitHasFault,
  unitHealthStatus,
  writeStatusBadge,
} from "./maintenance-logic.ts";
import { MAINTENANCE_CARD_STYLES } from "./maintenance-styles.ts";

export type MaintenanceSectionsMode = "all" | "overview" | "diagnostics";

export interface HealthMaintenanceCardConfig {
  type?: string;
  show_header?: boolean;
  default_expand_diagnostics?: boolean;
  sections?: MaintenanceSectionsMode;
  room_navigation_enabled?: boolean;
  language?: string;
}

const _META = cardMeta("meltem-health-maintenance-card");
const _WS_TYPE = "meltem_ventilation/maintenance_overview";
const _WS_SUB_TYPE = "meltem_ventilation/subscribe_maintenance_overview";

function _chipToneClass(tone: BadgeTone | FilterUrgencyKind | "subtle" | "" | undefined): string {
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
    case "subtle":
      return " is-subtle";
    default:
      return "";
  }
}

export class MeltemHealthMaintenanceCard extends LitElement {
  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_CHIP_STYLES,
    MV_CONFIRM_BAR_STYLES,
    MV_KPI_TILE_STYLES,
    MV_STATUS_TONE_STYLES,
    MAINTENANCE_CARD_STYLES,
  ];

  static override properties = {
    _config: { state: true },
    _expandedUnits: { state: true },
    _expandedReadGroups: { state: true },
    _cumulativeExpanded: { state: true },
    _confirmReset: { state: true },
    _resetting: { state: true },
    _nowMs: { state: true },
  };

  declare private _config: HealthMaintenanceCardConfig;
  declare private _expandedUnits: ReadonlySet<string>;
  declare private _expandedReadGroups: ReadonlySet<string>;
  declare private _cumulativeExpanded: boolean;
  declare private _confirmReset: boolean;
  declare private _resetting: boolean;
  declare private _nowMs: number;

  private readonly _widget: WidgetDataController<MaintenanceOverviewPayload>;
  private readonly _clock: IntervalController;
  private _cumulativeUserToggled = false;
  private _lastDefaultExpandDiag: boolean | undefined;

  private readonly _onVisibilityChange = (): void => {
    if (
      typeof document !== "undefined" &&
      !document.hidden &&
      this._hasVisibleRelativeTimestamps()
    ) {
      this._nowMs = Date.now();
    }
  };

  constructor() {
    super();
    this._config = {};
    this._expandedUnits = new Set();
    this._expandedReadGroups = new Set();
    this._cumulativeExpanded = false;
    this._confirmReset = false;
    this._resetting = false;
    this._nowMs = Date.now();
    this._widget = new WidgetDataController<MaintenanceOverviewPayload>(this, {
      subscribeType: _WS_SUB_TYPE,
      fallbackType: _WS_TYPE,
      getParams: () => ({
        language: resolveCardLang(this._widget.hass, this._config.language),
      }),
      getWatchKey: () => this._watchKey(),
      onData: () => {
        this._nowMs = Date.now();
      },
    });
    this._clock = new IntervalController(this);
  }

  static getStubConfig(): Record<string, unknown> {
    return _META.stubConfig();
  }

  static getConfigForm(): Record<string, unknown> {
    return _META.configForm ? _META.configForm() : { schema: [] };
  }

  public override connectedCallback(): void {
    super.connectedCallback();
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this._onVisibilityChange);
    }
    this._clock.ensure(() => {
      if (
        (typeof document === "undefined" || !document.hidden) &&
        this._hasVisibleRelativeTimestamps()
      ) {
        this._nowMs = Date.now();
      }
    }, 10_000);
  }

  public override disconnectedCallback(): void {
    super.disconnectedCallback();
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this._onVisibilityChange);
    }
  }

  public setConfig(config: HealthMaintenanceCardConfig | null | undefined): void {
    const raw = (config && typeof config === "object" ? config : {}) as HealthMaintenanceCardConfig;
    this._config = {
      ...raw,
      room_navigation_enabled:
        typeof raw.room_navigation_enabled === "boolean" ? raw.room_navigation_enabled : undefined,
    };
    const nextDefault = Boolean(this._config.default_expand_diagnostics);
    if (!this._cumulativeUserToggled || nextDefault !== this._lastDefaultExpandDiag) {
      this._cumulativeExpanded = nextDefault;
      this._lastDefaultExpandDiag = nextDefault;
    }
    this._widget.resetForConfig(false);
  }

  public set hass(hass: HomeAssistant | undefined) {
    this._widget.setHass(hass);
  }

  public get hass(): HomeAssistant | undefined {
    return this._widget.hass ?? undefined;
  }

  public getCardSize(): number {
    const mode = this._sectionsMode();
    return mode === "all" ? _META.cardSize : 4;
  }

  private _sectionsMode(): MaintenanceSectionsMode {
    const raw = this._config.sections;
    if (raw === "overview" || raw === "diagnostics") return raw;
    return "all";
  }

  private _hasVisibleRelativeTimestamps(): boolean {
    const data = this._widget.data;
    if (!data?.found || !data.gateway) return false;
    return this._sectionsMode() !== "diagnostics" || this._expandedUnits.size > 0;
  }

  public getGridOptions(): Record<string, unknown> {
    return { ..._META.gridOptions };
  }

  private _watchKey(): string {
    const hass = this._widget.hass;
    const data = this._widget.data;
    if (!hass?.states || !data) return "";
    const parts: string[] = [];
    for (const eid of Object.values(data.gateway?.entities ?? {})) {
      if (eid) parts.push(`${eid}=${hass.states[eid]?.state ?? ""}`);
    }
    for (const eid of Object.values(data.cumulative.entities)) {
      if (eid) parts.push(`${eid}=${hass.states[eid]?.state ?? ""}`);
    }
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
    for (const unit of data.units) {
      for (const eid of Object.values(unit.entities)) {
        if (eid) parts.push(`${eid}=${hass.states[eid]?.state ?? ""}`);
      }
    }
    return parts.join("|");
  }

  private _locale(): string {
    return resolveCardLang(this._widget.hass, this._config.language, this._widget.data?.language);
  }

  private _lang(): CardLocale {
    return resolveCardLangKey(
      this._widget.hass,
      this._config.language,
      this._widget.data?.language,
    );
  }

  private _t(key: MaintenanceCardI18nKey, vars?: Record<string, string | number>): string {
    return tCard(MAINTENANCE_CARD_I18N, this._lang(), key, vars);
  }

  private _serverNow(): number {
    return this._widget.serverNowMs(this._nowMs);
  }

  private _toggleUnit(key: string): void {
    const next = new Set(this._expandedUnits);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
      this._nowMs = Date.now();
    }
    this._expandedUnits = next;
  }

  private _toggleReadGroups(key: string): void {
    const next = new Set(this._expandedReadGroups);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    this._expandedReadGroups = next;
  }

  private _canNavigateRoom(path: string | null | undefined): path is string {
    if (!path) return false;
    return this._config.room_navigation_enabled === true || path.startsWith("/");
  }

  private _roomHref(path: string): string {
    const pathname = typeof window !== "undefined" ? (window.location?.pathname ?? "") : "";
    return resolveNavigationPath(pathname, path);
  }

  private _focusElement(selector: string): void {
    void this.updateComplete.then(() => {
      if (!this.isConnected) return;
      this.shadowRoot?.querySelector<HTMLElement>(selector)?.focus();
    });
  }

  private _openResetConfirm(): void {
    this._confirmReset = true;
    this._focusElement(".hm-confirm-cancel");
  }

  private _cancelResetConfirm(): void {
    this._confirmReset = false;
    this._focusElement(".hm-reset-trigger");
  }

  private _navigateLink(ev: MouseEvent, path: string | null): void {
    if (!path) return;
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) return;
    ev.preventDefault();
    navigateToLovelacePath(path);
  }

  private async _confirmResetCounters(resetEntityId: string): Promise<void> {
    const hass = this._widget.hass;
    if (!hass || this._resetting) return;
    this._resetting = true;
    try {
      await callHaService(hass, "button", "press", {}, { entity_id: resetEntityId });
      this._confirmReset = false;
      showToast(this._t("reset_toast"), { kind: "success", host: this });
      if (!this._widget.isSubscribed) {
        this._widget.invalidateWatchKey();
        void this._widget.refresh();
      }
      this._focusElement(".hm-reset-trigger");
    } catch (err) {
      showToast(extractHaErrorMessage(err), { kind: "error", host: this });
    } finally {
      this._resetting = false;
    }
  }

  private _renderHeader(overall: OverallHealthKind): TemplateResult | typeof nothing {
    if (this._config.show_header === false) return nothing;
    const mode = this._sectionsMode();
    const pillTone: BadgeTone =
      overall === "offline"
        ? "error"
        : overall === "attention"
          ? "warn"
          : overall === "waiting"
            ? "info"
            : "ok";
    const pillIcon =
      overall === "offline"
        ? "mdi:lan-disconnect"
        : overall === "attention"
          ? "mdi:alert-outline"
          : overall === "waiting"
            ? "mdi:clock-outline"
            : "mdi:check-circle-outline";
    const pillText =
      overall === "offline"
        ? this._t("status_offline")
        : overall === "attention"
          ? this._t("status_attention")
          : overall === "waiting"
            ? this._t("status_waiting")
            : this._t("status_healthy");
    const titleKey: MaintenanceCardI18nKey =
      mode === "overview"
        ? "title_overview"
        : mode === "diagnostics"
          ? "title_diagnostics"
          : "title";
    const titleIcon =
      mode === "overview"
        ? "mdi:router-network"
        : mode === "diagnostics"
          ? "mdi:pulse"
          : "mdi:wrench-cog";
    return html`
      <div class="mv-card-header">
        <h2 class="mv-card-title hm-title">
          <ha-icon icon=${titleIcon} aria-hidden="true"></ha-icon>
          <span>${this._t(titleKey)}</span>
        </h2>
        ${
          mode !== "diagnostics"
            ? html`
                <span class="mv-chip${_chipToneClass(pillTone)}">
                  <ha-icon icon=${pillIcon} aria-hidden="true"></ha-icon>
                  <span>${pillText}</span>
                </span>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderChip(
    icon: string,
    text: string,
    entityId?: string,
    tone?: BadgeTone | "subtle",
  ): TemplateResult {
    const cls = `mv-chip${_chipToneClass(tone)}`;
    if (entityId) {
      return html`
        <button
          type="button"
          class=${cls}
          @click=${() => dispatchMoreInfo(this, entityId)}
        >
          <ha-icon icon=${icon} aria-hidden="true"></ha-icon>
          <span>${text}</span>
        </button>
      `;
    }
    return html`
      <span class=${cls}>
        <ha-icon icon=${icon} aria-hidden="true"></ha-icon>
        <span>${text}</span>
      </span>
    `;
  }

  private _renderCallout(message: string): TemplateResult {
    return html`
      <div class="mv-alert-row sev-warning hm-callout" role="status">
        <ha-icon class="mv-alert-row-icon" icon="mdi:alert-outline" aria-hidden="true"></ha-icon>
        <span class="hm-callout-text">${message}</span>
      </div>
    `;
  }

  private _renderGatewaySection(
    gw: MaintenanceGatewayPayload,
    overallHealthy: boolean,
  ): TemplateResult {
    const locale = this._locale();
    const connTone: BadgeTone | "subtle" =
      gw.connected === true
        ? overallHealthy
          ? "subtle"
          : "ok"
        : gw.connected === false
          ? "error"
          : "info";
    const connIcon =
      gw.connected === true
        ? "mdi:lan-connect"
        : gw.connected === false
          ? "mdi:lan-disconnect"
          : "mdi:lan-pending";
    const connText =
      gw.connected === true
        ? this._t("conn_connected")
        : gw.connected === false
          ? this._t("conn_disconnected")
          : this._t("conn_unknown");
    const rateTone = successRateTone(gw.request_success_rate);
    const unitsTone: BadgeTone =
      gw.configured_unit_count === 0
        ? "muted"
        : gw.available_unit_count === 0 && gw.connected === false
          ? "error"
          : gw.available_unit_count < gw.configured_unit_count
            ? "warn"
            : "ok";
    const unitsSub =
      gw.reported_device_count !== null && gw.reported_device_count !== gw.configured_unit_count
        ? this._t("kpi_units_reported", { reported: gw.reported_device_count })
        : "";
    const respText =
      gw.mean_response_time_ms !== null
        ? `${formatDecimal(gw.mean_response_time_ms, 0, locale)} ms`
        : "—";
    const rateText =
      gw.request_success_rate !== null ? formatPercent(gw.request_success_rate, 0, locale) : "—";
    const lastAnswerText = formatRelativeAge(gw.last_answer_iso, this._serverNow(), locale);

    const optChips: TemplateResult[] = [];
    if (gw.rf_load_current_hour !== null) {
      const val = formatPercent(gw.rf_load_current_hour, 2, locale);
      optChips.push(
        this._renderChip(
          "mdi:radio-tower",
          this._t("chip_rf_load", { value: val }),
          gw.entities.gateway_rf_load_current_hour,
        ),
      );
    }
    if (gw.rf_messages_current_hour !== null) {
      optChips.push(
        this._renderChip(
          "mdi:message-processing-outline",
          this._t("chip_rf_messages", {
            count: formatInteger(gw.rf_messages_current_hour, locale),
          }),
          gw.entities.gateway_rf_messages_current_hour,
        ),
      );
    }
    if (gw.uptime_days !== null) {
      optChips.push(
        this._renderChip(
          "mdi:timer-outline",
          this._t("chip_uptime", { days: formatDecimal(gw.uptime_days, 1, locale) }),
          gw.entities.gateway_uptime,
        ),
      );
    }
    if (gw.backoff_seconds !== null && gw.backoff_seconds > 0) {
      optChips.push(
        this._renderChip(
          "mdi:clock-alert-outline",
          this._t("chip_backoff", { seconds: Math.round(gw.backoff_seconds) }),
          undefined,
          "warn",
        ),
      );
    }
    if (gw.consecutive_timeouts > 0) {
      optChips.push(
        this._renderChip(
          "mdi:alert-outline",
          this._t("chip_timeouts", { count: formatInteger(gw.consecutive_timeouts, locale) }),
          undefined,
          "warn",
        ),
      );
    }

    const connEntity = gw.entities.gateway_connectivity;
    return html`
      <section class="hm-section">
        <div class="hm-section-head">
          <h3 class="hm-section-title">${this._t("gateway_heading")}</h3>
          <div class="hm-gateway-head-badges">
            <span class="mv-chip is-muted">
              ${this._t(transportLabelKey(gw.connection_type))}
            </span>
            ${this._renderChip(connIcon, connText, connEntity, connTone)}
          </div>
        </div>

        <div class="mv-kpi-grid hm-kpi-grid">
          ${this._renderKpiTile(
            this._t("kpi_units"),
            `${gw.available_unit_count}/${gw.configured_unit_count}`,
            unitsSub,
            unitsTone,
            gw.entities.gateway_connected_devices,
          )}
          ${this._renderKpiTile(
            this._t("kpi_response_time"),
            respText,
            "",
            "muted",
            gw.entities.gateway_response_time,
          )}
          ${this._renderKpiTile(
            this._t("kpi_success_rate"),
            rateText,
            "",
            rateTone,
            gw.entities.gateway_success_rate,
          )}
          ${this._renderKpiTile(
            this._t("kpi_last_answer"),
            lastAnswerText,
            "",
            gw.connected === false ? "error" : "muted",
            gw.entities.gateway_last_answer,
          )}
        </div>

        ${optChips.length > 0 ? html`<div class="hm-chip-row">${optChips}</div>` : nothing}
        ${
          gw.last_job_error
            ? this._renderCallout(this._t("last_job_error", { error: gw.last_job_error }))
            : nothing
        }
      </section>
    `;
  }

  private _renderKpiTile(
    label: string,
    value: string,
    sub: string,
    tone: BadgeTone,
    entityId?: string,
  ): TemplateResult {
    const tileToneClass = tone === "warn" ? " is-warn" : tone === "error" ? " is-error" : "";
    const showDot = tone === "ok" || tone === "warn" || tone === "error";
    const content = html`
      <span class="hm-kpi-label">${label}</span>
      <span class="hm-kpi-val-row">
        ${showDot ? html`<span class="hm-kpi-dot ${tone}" aria-hidden="true"></span>` : nothing}
        <span class="mv-kpi-val">${value}</span>
      </span>
      ${sub ? html`<span class="hm-kpi-sub">${sub}</span>` : nothing}
    `;
    if (entityId) {
      return html`
        <button
          type="button"
          class="mv-kpi-tile${tileToneClass}"
          @click=${() => dispatchMoreInfo(this, entityId)}
        >
          ${content}
        </button>
      `;
    }
    return html`<div class="mv-kpi-tile${tileToneClass}">${content}</div>`;
  }

  private _renderFiltersSection(filters: readonly MaintenanceFilterItemPayload[]): TemplateResult {
    const lang = this._lang();
    const summary = summarizeFilters(filters);
    const missing = summary.unavailable + summary.unknown;
    let badgeTone: BadgeTone = "muted";
    let badgeText: string;
    if (summary.due > 0) {
      badgeTone = "error";
      badgeText = this._t("filters_due_count", { count: summary.due });
    } else if (summary.soon > 0) {
      badgeTone = "warn";
      badgeText = this._t("filters_soon_count", { count: summary.soon });
    } else if (summary.total > 0 && missing === summary.total) {
      badgeTone = "muted";
      badgeText =
        summary.unavailable === summary.total
          ? tCard(COMMON_UI_I18N, lang, "unavailable")
          : this._t("filters_waiting");
    } else if (missing > 0) {
      badgeTone = "muted";
      badgeText = this._t("filters_partial_ok", { ok: summary.ok, total: summary.total });
    } else {
      badgeTone = "ok";
      badgeText = this._t("filters_all_ok");
    }
    return html`
      <section class="hm-section">
        <div class="hm-section-head">
          <h3 class="hm-section-title">${this._t("filters_heading")}</h3>
          <span class="mv-chip is-compact${_chipToneClass(badgeTone)}">
            ${badgeText}
          </span>
        </div>

        <div class="hm-list">
          ${filters.map((item) => this._renderFilterRow(item))}
        </div>
      </section>
    `;
  }

  private _renderFilterRow(item: MaintenanceFilterItemPayload): TemplateResult {
    const lang = this._lang();
    const locale = this._locale();
    const urgency = filterUrgency(item);
    const pct = filterBarPercent(item);
    const estDate =
      urgency !== "due"
        ? formatEstimatedDueDate(item.days_until_filter_change, this._serverNow(), locale)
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
            : this._t("filter_unknown");
    const statusText = estDate
      ? `${baseStatus} · ${this._t("filter_due_date", { date: estDate })}`
      : baseStatus;
    const statusChipClass = `mv-chip hm-filter-status${_chipToneClass(urgency)}`;
    const targetEntity = item.days_entity_id ?? item.filter_entity_id;
    const fallbackNameEntity =
      targetEntity ?? item.operating_hours_entity_id ?? item.fan_motor_hours_entity_id;
    const hasHours = item.operating_hours !== null || item.fan_motor_hours !== null;
    const opEntity = item.operating_hours_entity_id;
    const fanEntity = item.fan_motor_hours_entity_id;
    const canNav = this._canNavigateRoom(item.navigation_path);

    return html`
      <div class="hm-filter-row">
        <div class="hm-filter-top">
          ${
            canNav
              ? html`
                  <a
                    class="hm-filter-name-btn"
                    href=${this._roomHref(item.navigation_path)}
                    @click=${(ev: MouseEvent) => this._navigateLink(ev, item.navigation_path)}
                  >
                    <span class="hm-filter-name-text">
                      <span>${item.name}</span>
                      <span class="hm-profile-tag">${item.profile_label}</span>
                    </span>
                    <ha-icon class="mv-drill-icon" icon="mdi:chevron-right" aria-hidden="true"></ha-icon>
                  </a>
                `
              : fallbackNameEntity
                ? html`
                    <button
                      type="button"
                      class="hm-filter-name-btn"
                      @click=${() => dispatchMoreInfo(this, fallbackNameEntity)}
                    >
                      <span class="hm-filter-name-text">
                        <span>${item.name}</span>
                        <span class="hm-profile-tag">${item.profile_label}</span>
                      </span>
                      <ha-icon
                        class="mv-drill-icon"
                        icon="mdi:information-outline"
                        aria-hidden="true"
                      ></ha-icon>
                    </button>
                  `
                : html`
                    <span class="hm-filter-name-static">
                      <span class="hm-filter-name-text">
                        <span>${item.name}</span>
                        <span class="hm-profile-tag">${item.profile_label}</span>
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
          class="hm-bar-track"
          role="progressbar"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow=${pct ?? nothing}
          aria-valuetext=${statusText}
          aria-label=${this._t("filter_bar_aria", { unit: item.name, status: statusText })}
        >
          <div class="hm-bar-fill ${urgency}" style="width: ${pct ?? 0}%"></div>
        </div>
        ${
          hasHours
            ? html`
                <div class="hm-filter-meta">
                  ${
                    item.operating_hours !== null
                      ? opEntity
                        ? html`
                            <button
                              type="button"
                              class="hm-meta-link"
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
                              class="hm-meta-link"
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

  private _renderUnitsSection(units: readonly MaintenanceUnitHealthPayload[]): TemplateResult {
    return html`
      <section class="hm-section">
        <div class="hm-section-head">
          <h3 class="hm-section-title">${this._t("units_heading")}</h3>
        </div>
        <div class="hm-list">
          ${units.map((unit) => this._renderUnitRow(unit))}
        </div>
      </section>
    `;
  }

  private _renderUnitRow(unit: MaintenanceUnitHealthPayload): TemplateResult {
    const lang = this._lang();
    const health = unitHealthStatus(unit);
    const expanded = this._expandedUnits.has(unit.key);
    const safeKey = unit.key.replace(/[^a-zA-Z0-9_-]/g, "_");
    const panelId = `hm-unit-panel-${safeKey}`;
    const hasFaultFlag = unitHasFault(unit);
    const statusLabel =
      health === "offline"
        ? this._t("unit_status_offline")
        : health === "fault"
          ? this._t("unit_fault_badge")
          : health === "stale"
            ? this._t("unit_status_stale")
            : health === "ok"
              ? this._t("unit_status_ok")
              : this._t("unit_status_unknown");
    const badgeTone: BadgeTone =
      health === "offline" || health === "fault"
        ? "error"
        : health === "stale"
          ? "warn"
          : health === "ok"
            ? "ok"
            : "muted";

    return html`
      <div class="hm-unit-item">
        <button
          type="button"
          class="hm-unit-summary"
          aria-expanded=${expanded ? "true" : "false"}
          aria-controls=${expanded ? panelId : nothing}
          @click=${() => this._toggleUnit(unit.key)}
        >
          <div class="hm-unit-left">
            <span class="hm-dot ${health}" aria-hidden="true"></span>
            <div class="hm-unit-text">
              <div class="hm-unit-name-line">
                <span class="hm-unit-name">${unit.name}</span>
                <span class="hm-unit-slave">
                  ${this._t("unit_address", { slave: unit.slave })} · ${unit.profile_label}
                </span>
              </div>
              ${
                unit.rf_signal_strength !== null || unit.rf_last_seen_age_seconds !== null
                  ? html`
                      <span class="hm-unit-sub">
                        ${
                          unit.rf_signal_strength !== null
                            ? this._t("unit_rf_rssi", {
                                rssi: formatInteger(unit.rf_signal_strength, this._locale()),
                              })
                            : ""
                        }${
                          unit.rf_signal_strength !== null && unit.rf_last_seen_age_seconds !== null
                            ? " · "
                            : ""
                        }${
                          unit.rf_last_seen_age_seconds !== null
                            ? this._t("unit_rf_age", {
                                age: formatAgeSeconds(unit.rf_last_seen_age_seconds, lang),
                              })
                            : ""
                        }
                      </span>
                    `
                  : nothing
              }
            </div>
          </div>

          <div class="hm-unit-right">
            ${
              health !== "fault" && hasFaultFlag
                ? html`<span class="mv-chip is-compact is-error">${this._t("unit_fault_badge")}</span>`
                : nothing
            }
            ${
              health === "fault" && unit.data_health_stale === true
                ? html`<span class="mv-chip is-compact is-warn">${this._t("unit_status_stale")}</span>`
                : nothing
            }
            <span class="mv-chip is-compact${_chipToneClass(badgeTone)}">${statusLabel}</span>
            <ha-icon
              class="hm-chevron ${expanded ? "open" : ""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </div>
        </button>

        ${expanded ? this._renderUnitDetails(unit, panelId) : nothing}
      </div>
    `;
  }

  private _renderUnitTelemetryChips(
    unit: MaintenanceUnitHealthPayload,
    lang: CardLocale,
    nowMs: number,
  ): TemplateResult | typeof nothing {
    const chips: TemplateResult[] = [];
    if (unit.error_status === true) {
      chips.push(
        this._renderChip(
          "mdi:alert-circle-outline",
          this._t("fault_error_status"),
          unit.entities.error_status,
          "error",
        ),
      );
    }
    if (unit.device_fault === true) {
      chips.push(
        this._renderChip(
          "mdi:alert-octagon-outline",
          this._t("fault_device_fault"),
          unit.entities.device_fault,
          "error",
        ),
      );
    }
    if (unit.value_error_status === true) {
      chips.push(
        this._renderChip(
          "mdi:alert-outline",
          this._t("fault_value_error"),
          unit.entities.value_error_status,
          "error",
        ),
      );
    }
    if (unit.rf_comm_status === true) {
      chips.push(
        this._renderChip(
          "mdi:radio-tower",
          this._t("fault_rf_comm"),
          unit.entities.rf_comm_status,
          "error",
        ),
      );
    }
    if (unit.entities.connectivity) {
      const connIcon =
        unit.connectivity === true
          ? "mdi:lan-connect"
          : unit.connectivity === false
            ? "mdi:lan-disconnect"
            : "mdi:lan-pending";
      const connText =
        unit.connectivity === true
          ? this._t("conn_connected")
          : unit.connectivity === false
            ? this._t("conn_disconnected")
            : this._t("conn_unknown");
      chips.push(
        this._renderChip(
          connIcon,
          connText,
          unit.entities.connectivity,
          unit.connectivity === false ? "error" : undefined,
        ),
      );
    }
    if (unit.entities.data_health) {
      const dhText =
        unit.data_health_stale === true
          ? this._t("unit_chip_data_stale")
          : unit.data_health_stale === false
            ? this._t("unit_chip_data_fresh")
            : this._t("unit_chip_data_health");
      chips.push(
        this._renderChip(
          "mdi:heart-pulse",
          dhText,
          unit.entities.data_health,
          unit.data_health_stale === true ? "warn" : undefined,
        ),
      );
    }
    if (unit.last_successful_update !== null || unit.entities.last_successful_update) {
      chips.push(
        this._renderChip(
          "mdi:clock-check-outline",
          this._t("unit_chip_updated", {
            age: formatRelativeAge(unit.last_successful_update, nowMs, lang),
          }),
          unit.entities.last_successful_update,
        ),
      );
    }
    if (unit.rf_signal_strength !== null) {
      chips.push(
        this._renderChip(
          "mdi:signal-variant",
          this._t("unit_rf_rssi", {
            rssi: formatInteger(unit.rf_signal_strength, this._locale()),
          }),
          unit.entities.rf_signal_strength,
        ),
      );
    }
    if (unit.rf_last_seen_age_seconds !== null) {
      chips.push(
        this._renderChip(
          "mdi:radio-tower",
          this._t("unit_rf_age", {
            age: formatAgeSeconds(unit.rf_last_seen_age_seconds, lang),
          }),
          unit.entities.rf_last_seen_age_seconds,
        ),
      );
    }
    return chips.length > 0 ? html`<div class="hm-chip-row">${chips}</div>` : nothing;
  }

  private _renderReadGroupsBlock(
    unit: MaintenanceUnitHealthPayload,
    lang: CardLocale,
    nowMs: number,
  ): TemplateResult | typeof nothing {
    if (unit.read_groups.length === 0) return nothing;
    const { issueGroups, waitingGroups, healthyGroups } = partitionReadGroups(unit.read_groups);
    const total = unit.read_groups.length;
    const showAll = total <= 4 || this._expandedReadGroups.has(unit.key);
    const visibleGroups = showAll
      ? [...issueGroups, ...waitingGroups, ...healthyGroups]
      : [...issueGroups, ...waitingGroups];
    const summaryText =
      issueGroups.length > 0
        ? this._t("read_groups_summary_issues", {
            issues: issueGroups.length,
            fresh: healthyGroups.length,
            total,
          })
        : this._t("read_groups_summary_ok", {
            fresh: healthyGroups.length,
            total,
          });
    const summaryTone: BadgeTone =
      issueGroups.length > 0 ? "warn" : healthyGroups.length === total ? "ok" : "muted";
    const gridId = `hm-unit-groups-${unit.key.replace(/[^a-zA-Z0-9_-]/g, "_")}`;

    return html`
      <div class="hm-groups-block">
        <div class="hm-groups-head">
          <span class="hm-subhead">${this._t("read_groups_label")}</span>
          <span class="hm-groups-head-right">
            <span class="mv-chip is-compact${_chipToneClass(summaryTone)}">
              ${summaryText}
            </span>
            ${
              total > 4 && healthyGroups.length > 0
                ? html`
                    <button
                      type="button"
                      class="mv-chip hm-groups-toggle"
                      aria-expanded=${showAll ? "true" : "false"}
                      aria-controls=${visibleGroups.length > 0 ? gridId : nothing}
                      @click=${() => this._toggleReadGroups(unit.key)}
                    >
                      <span>
                        ${
                          showAll
                            ? this._t("read_groups_hide_healthy")
                            : this._t("read_groups_show_all", { count: total })
                        }
                      </span>
                      <ha-icon
                        icon=${showAll ? "mdi:chevron-up" : "mdi:chevron-down"}
                        aria-hidden="true"
                      ></ha-icon>
                    </button>
                  `
                : nothing
            }
          </span>
        </div>
        ${
          visibleGroups.length > 0
            ? html`
                <div id=${gridId} class="hm-group-grid">
                  ${visibleGroups.map((grp) => {
                    const cls = classifyReadGroup(grp);
                    const stateText =
                      cls.state === "stale"
                        ? this._t("group_stale")
                        : cls.state === "retrying"
                          ? this._t("group_retrying")
                          : cls.state === "unsupported"
                            ? this._t("group_unsupported")
                            : cls.state === "fresh"
                              ? this._t("group_fresh")
                              : this._t("group_waiting");
                    return html`
                      <div class="hm-group-row ${cls.isWarnRow ? "is-warn" : ""}">
                        <div class="hm-group-top">
                          <span class="hm-group-name">
                            ${readGroupLabel(grp.group, lang)}
                          </span>
                          <span class="hm-group-age">
                            ${formatRelativeAge(grp.last_successful_read, nowMs, lang)}
                          </span>
                          <span class="mv-chip is-compact${_chipToneClass(cls.tone)}">
                            ${stateText}
                          </span>
                        </div>
                        ${
                          grp.consecutive_failures > 0 || grp.last_error
                            ? html`
                                <div class="hm-group-meta">
                                  ${
                                    grp.consecutive_failures > 0
                                      ? this._t("group_failures", {
                                          count: grp.consecutive_failures,
                                        })
                                      : ""
                                  }${
                                    grp.consecutive_failures > 0 && grp.last_error ? " · " : ""
                                  }${grp.last_error ?? ""}
                                </div>
                              `
                            : nothing
                        }
                      </div>
                    `;
                  })}
                </div>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderUnitDetails(unit: MaintenanceUnitHealthPayload, panelId: string): TemplateResult {
    const lang = this._lang();
    const nowMs = this._serverNow();
    const canNav = this._canNavigateRoom(unit.navigation_path);
    const fallbackEntity =
      unit.entities.connectivity ?? unit.entities.data_health ?? unit.entities.error_status;
    const hasActions = canNav || Boolean(fallbackEntity) || Boolean(unit.device_url);

    return html`
      <div id=${panelId} class="hm-unit-details">
        ${
          unit.last_room_error
            ? this._renderCallout(this._t("last_room_error", { error: unit.last_room_error }))
            : nothing
        }

        ${this._renderUnitTelemetryChips(unit, lang, nowMs)}
        ${this._renderReadGroupsBlock(unit, lang, nowMs)}

        <div>
          <div class="hm-subhead">${this._t("writes_label")}</div>
          ${
            unit.recent_writes.length > 0
              ? html`
                  <div class="hm-writes-list">
                    ${unit.recent_writes.map((wr) => {
                      const badge = writeStatusBadge(wr.status, lang);
                      return html`
                        <div class="hm-write-row">
                          <span>${formatWriteKeyLabel(wr.write_key, lang)}</span>
                          <span class="mv-chip is-compact${_chipToneClass(badge.tone)}">
                            ${badge.label}
                          </span>
                          ${
                            wr.last_error
                              ? html`<span class="hm-write-err">${wr.last_error}</span>`
                              : nothing
                          }
                        </div>
                      `;
                    })}
                  </div>
                `
              : html`<p class="hm-hint">${this._t("writes_none")}</p>`
          }
        </div>

        ${
          hasActions
            ? html`
                <div class="hm-detail-actions">
                  ${
                    canNav
                      ? html`
                          <a
                            class="mv-btn-secondary"
                            href=${this._roomHref(unit.navigation_path)}
                            @click=${(ev: MouseEvent) =>
                              this._navigateLink(ev, unit.navigation_path)}
                          >
                            <ha-icon icon="mdi:arrow-right" aria-hidden="true"></ha-icon>
                            ${this._t("open_room")}
                          </a>
                        `
                      : fallbackEntity
                        ? html`
                            <button
                              type="button"
                              class="mv-btn-secondary"
                              @click=${() => dispatchMoreInfo(this, fallbackEntity)}
                            >
                              <ha-icon icon="mdi:information-outline" aria-hidden="true"></ha-icon>
                              ${tCard(COMMON_UI_I18N, lang, "open_details")}
                            </button>
                          `
                        : nothing
                  }
                  ${
                    unit.device_url
                      ? html`
                          <a
                            class="mv-btn-secondary"
                            href=${unit.device_url}
                            @click=${(ev: MouseEvent) => this._navigateLink(ev, unit.device_url)}
                          >
                            <ha-icon icon="mdi:cog-outline" aria-hidden="true"></ha-icon>
                            ${this._t("open_device")}
                          </a>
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

  private _renderCumulativeSection(data: MaintenanceOverviewPayload): TemplateResult {
    const lang = this._lang();
    const locale = this._locale();
    const cum = data.cumulative;
    const gwUrl = data.gateway?.device_url ?? null;
    const resetEntity = cum.reset_button_entity_id;

    const tiles: Array<{ label: string; value: number; entityId?: string }> = [];
    if (cum.modbus_attempts_total !== null) {
      tiles.push({
        label: this._t("cumulative_attempts"),
        value: cum.modbus_attempts_total,
        entityId: cum.entities.gateway_modbus_attempts_total,
      });
    }
    if (cum.modbus_failures_total !== null) {
      tiles.push({
        label: this._t("cumulative_failures"),
        value: cum.modbus_failures_total,
        entityId: cum.entities.gateway_modbus_failures_total,
      });
    }
    if (cum.link_recycles_total !== null) {
      tiles.push({
        label: this._t("cumulative_recycles"),
        value: cum.link_recycles_total,
        entityId: cum.entities.gateway_link_recycles_total,
      });
    }
    if (cum.failed_read_groups_total !== null) {
      tiles.push({
        label: this._t("cumulative_read_failures"),
        value: cum.failed_read_groups_total,
        entityId: cum.entities.gateway_failed_read_groups_total,
      });
    }
    if (cum.write_issues_total !== null) {
      tiles.push({
        label: this._t("cumulative_write_issues"),
        value: cum.write_issues_total,
        entityId: cum.entities.gateway_write_issues_total,
      });
    }

    return html`
      <div class="hm-disclosure">
        <button
          type="button"
          class="hm-disclosure-btn"
          aria-expanded=${this._cumulativeExpanded ? "true" : "false"}
          aria-controls=${this._cumulativeExpanded ? "hm-cumulative-panel" : nothing}
          @click=${() => {
            this._cumulativeUserToggled = true;
            this._cumulativeExpanded = !this._cumulativeExpanded;
            if (!this._cumulativeExpanded) {
              this._confirmReset = false;
            }
          }}
        >
          <span class="hm-disclosure-left">
            <ha-icon icon="mdi:counter" aria-hidden="true"></ha-icon>
            <span>${this._t("cumulative_title")}</span>
          </span>
          <span class="hm-disclosure-right">
            <span class="mv-chip is-compact${cum.any_enabled ? " is-info" : ""}">
              ${this._t(cum.any_enabled ? "cumulative_badge_enabled" : "cumulative_badge_optional")}
            </span>
            <ha-icon
              class="hm-chevron ${this._cumulativeExpanded ? "open" : ""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </span>
        </button>

        ${
          this._cumulativeExpanded
            ? html`
                <div id="hm-cumulative-panel" class="hm-disclosure-body">
                  ${
                    cum.any_enabled
                      ? html`
                          ${
                            cum.period_started_at
                              ? html`
                                  <p class="hm-hint">
                                    ${this._t("cumulative_since", {
                                      date: formatShortDate(cum.period_started_at, locale),
                                    })}
                                  </p>
                                `
                              : nothing
                          }
                          ${
                            tiles.length > 0
                              ? html`
                                  <div class="mv-kpi-grid hm-cum-grid">
                                    ${tiles.map((tile) =>
                                      this._renderKpiTile(
                                        tile.label,
                                        formatInteger(tile.value, locale),
                                        "",
                                        "muted",
                                        tile.entityId,
                                      ),
                                    )}
                                  </div>
                                `
                              : html`<p class="hm-hint">${this._t("cumulative_no_counters_hint")}</p>`
                          }
                          ${
                            resetEntity
                              ? this._confirmReset
                                ? html`
                                    <div
                                      id="hm-reset-confirm-bar"
                                      class="mv-confirm-bar is-warn"
                                      role="region"
                                      aria-label=${this._t("reset_counters_btn")}
                                      @keydown=${(ev: KeyboardEvent) => {
                                        if (ev.key === "Escape" && !this._resetting) {
                                          ev.preventDefault();
                                          this._cancelResetConfirm();
                                        }
                                      }}
                                    >
                                      <span role="status">${this._t("reset_confirm_prompt")}</span>
                                      <div class="mv-confirm-actions">
                                        <button
                                          type="button"
                                          class="mv-btn-secondary hm-confirm-cancel"
                                          ?disabled=${this._resetting}
                                          @click=${() => this._cancelResetConfirm()}
                                        >
                                          ${tCard(COMMON_UI_I18N, lang, "cancel")}
                                        </button>
                                        <button
                                          type="button"
                                          class="mv-btn-secondary is-danger hm-confirm-submit"
                                          ?disabled=${this._resetting}
                                          @click=${() => this._confirmResetCounters(resetEntity)}
                                        >
                                          ${this._t("reset_confirm_btn")}
                                        </button>
                                      </div>
                                    </div>
                                  `
                                : html`
                                    <div>
                                      <button
                                        type="button"
                                        class="mv-btn-secondary hm-reset-trigger"
                                        @click=${() => this._openResetConfirm()}
                                      >
                                        <ha-icon icon="mdi:restart" aria-hidden="true"></ha-icon>
                                        ${this._t("reset_counters_btn")}
                                      </button>
                                    </div>
                                  `
                              : nothing
                          }
                        `
                      : html`
                          <p class="hm-hint">${this._t("cumulative_disabled_hint")}</p>
                          ${
                            gwUrl
                              ? html`
                                  <div>
                                    <a
                                      class="mv-btn-secondary"
                                      href=${gwUrl}
                                      @click=${(ev: MouseEvent) => this._navigateLink(ev, gwUrl)}
                                    >
                                      <ha-icon icon="mdi:cog-outline" aria-hidden="true"></ha-icon>
                                      ${this._t("link_gateway")}
                                    </a>
                                  </div>
                                `
                              : nothing
                          }
                        `
                  }
                </div>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderQuickLinks(data: MaintenanceOverviewPayload): TemplateResult | typeof nothing {
    const gwUrl = data.gateway?.device_url ?? null;
    const intUrl = data.integration_url;
    const repUrl = data.repairs_url;
    if (!intUrl && !repUrl && !gwUrl) return nothing;
    return html`
      <div class="hm-links-footer">
        ${
          intUrl
            ? html`
                <a
                  class="mv-btn-secondary"
                  href=${intUrl}
                  @click=${(ev: MouseEvent) => this._navigateLink(ev, intUrl)}
                >
                  <ha-icon icon="mdi:tune" aria-hidden="true"></ha-icon>
                  ${this._t("link_integration")}
                </a>
              `
            : nothing
        }
        ${
          repUrl
            ? html`
                <a
                  class="mv-btn-secondary"
                  href=${repUrl}
                  @click=${(ev: MouseEvent) => this._navigateLink(ev, repUrl)}
                >
                  <ha-icon icon="mdi:wrench-outline" aria-hidden="true"></ha-icon>
                  ${this._t("link_repairs")}
                </a>
              `
            : nothing
        }
        ${
          gwUrl
            ? html`
                <a
                  class="mv-btn-secondary"
                  href=${gwUrl}
                  @click=${(ev: MouseEvent) => this._navigateLink(ev, gwUrl)}
                >
                  <ha-icon icon="mdi:router-network" aria-hidden="true"></ha-icon>
                  ${this._t("link_gateway")}
                </a>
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
          ${renderCardSkeleton([24, 72, 72], tCard(COMMON_UI_I18N, lang, "loading"))}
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

    if (!data?.found || !data.gateway) {
      return html`
        <ha-card class="is-chrome-state">
          ${renderEmptyState(tCard(COMMON_UI_I18N, lang, "no_units"), "mdi:wrench-cog")}
        </ha-card>
      `;
    }

    const mode = this._sectionsMode();
    const overall = overallSystemHealth(data);
    const tone = maintenanceCardTone(overall);
    const overallHealthy = overall === "healthy";
    const showOverview = mode === "all" || mode === "overview";
    const showDiagnostics = mode === "all" || mode === "diagnostics";
    const isAllMode = showOverview && showDiagnostics;

    return html`
      <ha-card class="tone-${tone}">
        ${this._renderHeader(overall)}
        ${
          error
            ? html`
                <div class="hm-post-error">
                  ${renderPostLoadErrorBanner(error, tCard(COMMON_UI_I18N, lang, "retry"), () =>
                    this._widget.retry(),
                  )}
                </div>
              `
            : nothing
        }
        <div class="hm-wrap ${isAllMode ? "is-all" : ""}">
          ${
            showOverview
              ? html`
                  <div class="hm-col-overview">
                    ${this._renderGatewaySection(data.gateway, overallHealthy)}
                    ${
                      data.units.length > 0
                        ? this._renderFiltersSection(data.filters)
                        : renderEmptyState(
                            tCard(COMMON_UI_I18N, lang, "no_units"),
                            "mdi:air-filter",
                          )
                    }
                  </div>
                `
              : nothing
          }
          ${
            showDiagnostics
              ? html`
                  <div class="hm-col-diagnostics">
                    ${data.units.length > 0 ? this._renderUnitsSection(data.units) : nothing}
                    ${this._renderCumulativeSection(data)}
                  </div>
                `
              : nothing
          }
          ${showOverview ? this._renderQuickLinks(data) : nothing}
        </div>
      </ha-card>
    `;
  }
}
