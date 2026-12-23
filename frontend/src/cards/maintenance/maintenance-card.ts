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
import { formatDecimal, formatPercent } from "../../shared/format.ts";
import {
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_CONFIRM_BAR_STYLES,
  MV_KPI_TILE_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import { showToast } from "../../toast.ts";
import type { HomeAssistant } from "../../types.ts";
import { cardMeta } from "../meta.ts";
import {
  callHaService,
  dispatchMoreInfo,
  navigateToLovelacePath,
  resolveCardLang,
  resolveCardLangKey,
  tCard,
} from "../shared.ts";
import {
  countDueFilters,
  countSoonFilters,
  filterBarPercent,
  filterUrgency,
  formatAgeSeconds,
  formatEstimatedDueDate,
  formatRelativeAge,
  formatShortDate,
  formatWriteKeyLabel,
  overallSystemHealth,
  readGroupLabel,
  successRateTone,
  transportLabelKey,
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
  language?: string;
}

const _META = cardMeta("meltem-health-maintenance-card");
const _WS_TYPE = "meltem_ventilation/maintenance_overview";
const _WS_SUB_TYPE = "meltem_ventilation/subscribe_maintenance_overview";

export class MeltemHealthMaintenanceCard extends LitElement {
  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_BUTTON_STYLES,
    MV_CHIP_STYLES,
    MV_CONFIRM_BAR_STYLES,
    MV_KPI_TILE_STYLES,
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

  private _cumulativeUserToggled = false;
  private _lastDefaultExpandDiag: boolean | undefined;

  public override connectedCallback(): void {
    super.connectedCallback();
    this._clock.ensure(() => {
      if (typeof document === "undefined" || !document.hidden) {
        this._nowMs = Date.now();
      }
    }, 10_000);
  }

  public setConfig(config: HealthMaintenanceCardConfig): void {
    this._config = { ...config };
    const nextDefault = Boolean(config.default_expand_diagnostics);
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
      if (flt.filter_entity_id) {
        parts.push(`${flt.filter_entity_id}=${hass.states[flt.filter_entity_id]?.state ?? ""}`);
      }
      if (flt.days_entity_id) {
        parts.push(`${flt.days_entity_id}=${hass.states[flt.days_entity_id]?.state ?? ""}`);
      }
    }
    for (const unit of data.units) {
      const dh = unit.entities.data_health;
      if (dh) parts.push(`${dh}=${hass.states[dh]?.state ?? ""}`);
      const conn = unit.entities.connectivity;
      if (conn) parts.push(`${conn}=${hass.states[conn]?.state ?? ""}`);
    }
    return parts.join("|");
  }

  private _lang(): CardLocale {
    return resolveCardLangKey(
      this._widget.hass,
      this._config.language || this._widget.data?.language,
    );
  }

  private _t(key: MaintenanceCardI18nKey, vars?: Record<string, string | number>): string {
    return tCard(MAINTENANCE_CARD_I18N, this._lang(), key, undefined, vars);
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
    } catch (err) {
      showToast(extractHaErrorMessage(err), { kind: "error", host: this });
    } finally {
      this._resetting = false;
    }
  }

  private _renderHeader(data: MaintenanceOverviewPayload): TemplateResult | typeof nothing {
    if (this._config.show_header === false) return nothing;
    const mode = this._sectionsMode();
    const overall = overallSystemHealth(data);
    const pillClass = overall === "offline" ? "error" : overall === "attention" ? "warn" : "ok";
    const pillIcon =
      overall === "offline"
        ? "mdi:lan-disconnect"
        : overall === "attention"
          ? "mdi:alert-outline"
          : "mdi:check-circle-outline";
    const pillText =
      overall === "offline"
        ? this._t("status_offline")
        : overall === "attention"
          ? this._t("status_attention")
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
      <div class="mv-card-header hm-header">
        <div class="hm-title-row">
          <ha-icon icon=${titleIcon} aria-hidden="true"></ha-icon>
          <h2 class="hm-title">${this._t(titleKey)}</h2>
        </div>
        ${
          mode !== "diagnostics"
            ? html`
                <span class="hm-status-pill ${pillClass}">
                  <ha-icon icon="${pillIcon}" aria-hidden="true"></ha-icon>
                  <span>${pillText}</span>
                </span>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderGatewaySection(
    gw: MaintenanceGatewayPayload,
    overallHealthy: boolean,
  ): TemplateResult {
    const lang = this._lang();
    const connClass =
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
    const unitsSub =
      gw.reported_device_count !== null && gw.reported_device_count !== gw.configured_unit_count
        ? this._t("kpi_units_reported", { reported: gw.reported_device_count })
        : "";
    const respText =
      gw.mean_response_time_ms !== null
        ? `${formatDecimal(gw.mean_response_time_ms, 0, lang)} ms`
        : "—";
    const rateText =
      gw.request_success_rate !== null ? formatPercent(gw.request_success_rate, 0, lang) : "—";
    const lastAnswerText = formatRelativeAge(gw.last_answer_iso, this._serverNow(), lang);

    const optChips: TemplateResult[] = [];
    if (gw.rf_load_current_hour !== null) {
      const val = formatPercent(gw.rf_load_current_hour, 2, lang);
      const eid = gw.entities.gateway_rf_load_current_hour;
      optChips.push(html`
        <button
          type="button"
          class="hm-chip"
          @click=${() => {
            if (eid) dispatchMoreInfo(this, eid);
          }}
        >
          <ha-icon icon="mdi:radio-tower" aria-hidden="true"></ha-icon>
          ${this._t("chip_rf_load", { value: val })}
        </button>
      `);
    }
    if (gw.rf_messages_current_hour !== null) {
      const eid = gw.entities.gateway_rf_messages_current_hour;
      optChips.push(html`
        <button
          type="button"
          class="hm-chip"
          @click=${() => {
            if (eid) dispatchMoreInfo(this, eid);
          }}
        >
          <ha-icon icon="mdi:message-processing-outline" aria-hidden="true"></ha-icon>
          ${this._t("chip_rf_messages", { count: gw.rf_messages_current_hour })}
        </button>
      `);
    }
    if (gw.uptime_days !== null) {
      const eid = gw.entities.gateway_uptime;
      optChips.push(html`
        <button
          type="button"
          class="hm-chip"
          @click=${() => {
            if (eid) dispatchMoreInfo(this, eid);
          }}
        >
          <ha-icon icon="mdi:timer-outline" aria-hidden="true"></ha-icon>
          ${this._t("chip_uptime", { days: formatDecimal(gw.uptime_days, 1, lang) })}
        </button>
      `);
    }
    if (gw.backoff_seconds !== null && gw.backoff_seconds > 0) {
      optChips.push(html`
        <span class="hm-chip warn">
          <ha-icon icon="mdi:clock-alert-outline" aria-hidden="true"></ha-icon>
          ${this._t("chip_backoff", { seconds: Math.round(gw.backoff_seconds) })}
        </span>
      `);
    }
    if (gw.consecutive_timeouts > 0) {
      optChips.push(html`
        <span class="hm-chip warn">
          <ha-icon icon="mdi:alert-outline" aria-hidden="true"></ha-icon>
          ${this._t("chip_timeouts", { count: gw.consecutive_timeouts })}
        </span>
      `);
    }

    const connEntity = gw.entities.gateway_connectivity;
    return html`
      <section class="hm-section">
        <div class="hm-section-head">
          <h3 class="hm-section-title">${this._t("gateway_heading")}</h3>
          <div class="hm-gateway-head-badges">
            <span class="hm-transport-badge">
              ${this._t(transportLabelKey(gw.connection_type))}
            </span>
            ${
              connEntity
                ? html`
                    <button
                      type="button"
                      class="hm-status-pill ${connClass}"
                      @click=${() => dispatchMoreInfo(this, connEntity)}
                    >
                      <ha-icon icon="${connIcon}" aria-hidden="true"></ha-icon>
                      <span>${connText}</span>
                    </button>
                  `
                : html`
                    <span class="hm-status-pill ${connClass}">
                      <ha-icon icon="${connIcon}" aria-hidden="true"></ha-icon>
                      <span>${connText}</span>
                    </span>
                  `
            }
          </div>
        </div>

        <div class="hm-kpi-grid">
          ${this._renderKpiTile(
            this._t("kpi_units"),
            `${gw.available_unit_count}/${gw.configured_unit_count}`,
            unitsSub,
            gw.available_unit_count < gw.configured_unit_count ? "warn" : "ok",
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
            ? html`
                <div class="hm-callout" role="status">
                  <ha-icon icon="mdi:alert-outline" aria-hidden="true"></ha-icon>
                  <span>${this._t("last_job_error", { error: gw.last_job_error })}</span>
                </div>
              `
            : nothing
        }
      </section>
    `;
  }

  private _renderKpiTile(
    label: string,
    value: string,
    sub: string,
    tone: string,
    entityId?: string,
  ): TemplateResult {
    const valClass = tone === "ok" || tone === "warn" || tone === "error" ? tone : "";
    if (entityId) {
      return html`
        <button
          type="button"
          class="hm-kpi"
          @click=${() => dispatchMoreInfo(this, entityId)}
        >
          <span class="hm-kpi-label">${label}</span>
          <span class="hm-kpi-value ${valClass}">${value}</span>
          ${sub ? html`<span class="hm-kpi-sub">${sub}</span>` : nothing}
        </button>
      `;
    }
    return html`
      <div class="hm-kpi">
        <span class="hm-kpi-label">${label}</span>
        <span class="hm-kpi-value ${valClass}">${value}</span>
        ${sub ? html`<span class="hm-kpi-sub">${sub}</span>` : nothing}
      </div>
    `;
  }

  private _renderFiltersSection(filters: readonly MaintenanceFilterItemPayload[]): TemplateResult {
    const dueCount = countDueFilters(filters);
    const soonCount = countSoonFilters(filters);
    const badgeTone = dueCount > 0 ? "error" : soonCount > 0 ? "warn" : "ok";
    const badgeText =
      dueCount > 0
        ? this._t("filters_due_count", { count: dueCount })
        : soonCount > 0
          ? this._t("filters_soon_count", { count: soonCount })
          : this._t("filters_all_ok");
    return html`
      <section class="hm-section">
        <div class="hm-section-head">
          <h3 class="hm-section-title">${this._t("filters_heading")}</h3>
          <span class="hm-mini-badge ${badgeTone}">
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
    const urgency = filterUrgency(item);
    const pct = filterBarPercent(item);
    const estDate =
      urgency !== "due"
        ? formatEstimatedDueDate(item.days_until_filter_change, this._serverNow(), lang)
        : null;
    const baseStatus =
      urgency === "due"
        ? this._t("filter_due")
        : item.days_until_filter_change !== null
          ? this._t("filter_days_left", { days: item.days_until_filter_change })
          : this._t("filter_unknown");
    const statusText = estDate
      ? `${baseStatus} · ${this._t("filter_due_date", { date: estDate })}`
      : baseStatus;
    const targetEntity = item.days_entity_id ?? item.filter_entity_id;
    const hasHours = item.operating_hours !== null || item.fan_motor_hours !== null;
    const opEntity = item.operating_hours_entity_id;
    const fanEntity = item.fan_motor_hours_entity_id;

    return html`
      <div class="hm-filter-row">
        <div class="hm-filter-top">
          <button
            type="button"
            class="hm-filter-name-btn"
            @click=${() => navigateToLovelacePath(item.navigation_path)}
          >
            <span>${item.name}</span>
            <span class="hm-profile-tag">${item.profile_label}</span>
            <ha-icon class="mv-drill-icon" icon="mdi:chevron-right" aria-hidden="true"></ha-icon>
          </button>
          ${
            targetEntity
              ? html`
                  <button
                    type="button"
                    class="hm-filter-status ${urgency}"
                    @click=${() => dispatchMoreInfo(this, targetEntity)}
                  >
                    ${statusText}
                  </button>
                `
              : html`<span class="hm-filter-status ${urgency}">${statusText}</span>`
          }
        </div>
        <div
          class="hm-bar-track"
          role="progressbar"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow=${pct}
          aria-label=${this._t("filter_bar_aria", { unit: item.name, status: statusText })}
        >
          <div class="hm-bar-fill ${urgency}" style="width: ${pct}%"></div>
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
                              ${this._t("filter_hours", { op: item.operating_hours })}
                            </button>
                          `
                        : html`<span>${this._t("filter_hours", { op: item.operating_hours })}</span>`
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
                              ${this._t("filter_motor_hours", { fan: item.fan_motor_hours })}
                            </button>
                          `
                        : html`<span>${this._t("filter_motor_hours", { fan: item.fan_motor_hours })}</span>`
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
    const statusLabel =
      health === "offline"
        ? this._t("unit_status_offline")
        : health === "stale"
          ? this._t("unit_status_stale")
          : health === "ok"
            ? this._t("unit_status_ok")
            : this._t("unit_status_unknown");
    const badgeTone =
      health === "offline" ? "error" : health === "stale" ? "warn" : health === "ok" ? "ok" : "";
    const hasFaultFlag =
      unit.device_fault === true ||
      unit.value_error_status === true ||
      unit.rf_comm_status === true;

    return html`
      <div class="hm-unit-item">
        <button
          type="button"
          class="hm-unit-summary"
          aria-expanded=${expanded ? "true" : "false"}
          aria-label=${this._t(expanded ? "unit_collapse" : "unit_expand", { unit: unit.name })}
          @click=${() => this._toggleUnit(unit.key)}
        >
          <div class="hm-unit-left">
            <span class="hm-dot ${health}" aria-hidden="true"></span>
            <div class="hm-unit-text">
              <div class="hm-unit-name-line">
                <span class="hm-unit-name">${unit.name}</span>
                <span class="hm-unit-slave">#${unit.slave} · ${unit.profile_label}</span>
              </div>
              ${
                unit.rf_signal_strength !== null || unit.rf_last_seen_age_seconds !== null
                  ? html`
                      <span class="hm-unit-sub">
                        ${
                          unit.rf_signal_strength !== null
                            ? this._t("unit_rf_rssi", { rssi: unit.rf_signal_strength })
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
              hasFaultFlag
                ? html`<span class="hm-mini-badge error">${this._t("unit_fault_badge")}</span>`
                : nothing
            }
            <span class="hm-mini-badge ${badgeTone}">${statusLabel}</span>
            <ha-icon
              class="hm-chevron ${expanded ? "open" : ""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </div>
        </button>

        ${expanded ? this._renderUnitDetails(unit) : nothing}
      </div>
    `;
  }

  private _renderUnitDetails(unit: MaintenanceUnitHealthPayload): TemplateResult {
    const lang = this._lang();
    const nowMs = this._serverNow();
    return html`
      <div class="hm-unit-details">
        ${
          unit.last_room_error
            ? html`
                <div class="hm-callout" role="status">
                  <ha-icon icon="mdi:alert-outline" aria-hidden="true"></ha-icon>
                  <span>${this._t("last_room_error", { error: unit.last_room_error })}</span>
                </div>
              `
            : nothing
        }

        ${
          unit.read_groups.length > 0
            ? (
                () => {
                  const issueGroups = unit.read_groups.filter(
                    (g) => g.stale === true || g.consecutive_failures > 0 || g.last_error !== null,
                  );
                  const waitingGroups = unit.read_groups.filter(
                    (g) =>
                      g.stale === null && g.consecutive_failures === 0 && g.last_error === null,
                  );
                  const healthyGroups = unit.read_groups.filter(
                    (g) =>
                      g.stale === false && g.consecutive_failures === 0 && g.last_error === null,
                  );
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
                  return html`
                  <div class="hm-groups-block">
                    <div class="hm-groups-head">
                      <span class="hm-subhead">${this._t("read_groups_label")}</span>
                      <span class="hm-groups-head-right">
                        <span class="hm-mini-badge ${issueGroups.length > 0 ? "warn" : "ok"}">
                          ${summaryText}
                        </span>
                        ${
                          total > 4 && healthyGroups.length > 0
                            ? html`
                                <button
                                  type="button"
                                  class="hm-groups-toggle"
                                  aria-expanded=${showAll ? "true" : "false"}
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
                            <div class="hm-group-grid">
                              ${visibleGroups.map((grp) => {
                                const tone =
                                  grp.stale === true ? "warn" : grp.stale === false ? "ok" : "";
                                const stateText =
                                  grp.stale === true
                                    ? this._t("group_stale")
                                    : grp.stale === false
                                      ? this._t("group_fresh")
                                      : this._t("group_waiting");
                                return html`
                                  <div class="hm-group-row ${tone === "warn" ? "is-warn" : ""}">
                                    <div class="hm-group-top">
                                      <span class="hm-group-name">
                                        ${readGroupLabel(grp.group, lang)}
                                      </span>
                                      <span class="hm-group-age">
                                        ${formatRelativeAge(grp.last_successful_read, nowMs, lang)}
                                      </span>
                                      <span class="hm-mini-badge ${tone}">${stateText}</span>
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
                                                grp.consecutive_failures > 0 && grp.last_error
                                                  ? " · "
                                                  : ""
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
              )()
            : nothing
        }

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
                          <span class="hm-mini-badge ${badge.tone}">${badge.label}</span>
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

        <div class="hm-detail-actions">
          <button
            type="button"
            class="hm-btn"
            @click=${() => navigateToLovelacePath(unit.navigation_path)}
          >
            <ha-icon icon="mdi:arrow-right" aria-hidden="true"></ha-icon>
            ${this._t("open_room")}
          </button>
          ${
            unit.device_url
              ? html`
                  <a
                    class="hm-btn"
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
      </div>
    `;
  }

  private _renderCumulativeSection(data: MaintenanceOverviewPayload): TemplateResult {
    const lang = this._lang();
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
            <span class="hm-mini-badge ${cum.any_enabled ? "info" : ""}">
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
                <div class="hm-disclosure-body">
                  ${
                    cum.any_enabled
                      ? html`
                          ${
                            cum.period_started_at
                              ? html`
                                  <p class="hm-hint">
                                    ${this._t("cumulative_since", {
                                      date: formatShortDate(cum.period_started_at, lang),
                                    })}
                                  </p>
                                `
                              : nothing
                          }
                          ${
                            tiles.length > 0
                              ? html`
                                  <div class="hm-cum-grid">
                                    ${tiles.map((tile) =>
                                      this._renderKpiTile(
                                        tile.label,
                                        String(tile.value),
                                        "",
                                        "muted",
                                        tile.entityId,
                                      ),
                                    )}
                                  </div>
                                `
                              : nothing
                          }
                          ${
                            resetEntity
                              ? this._confirmReset
                                ? html`
                                    <div class="hm-confirm-bar" role="status">
                                      <span>${this._t("reset_confirm_prompt")}</span>
                                      <div class="hm-confirm-actions">
                                        <button
                                          type="button"
                                          class="hm-btn"
                                          ?disabled=${this._resetting}
                                          @click=${() => {
                                            this._confirmReset = false;
                                          }}
                                        >
                                          ${tCard(COMMON_UI_I18N, lang, "cancel")}
                                        </button>
                                        <button
                                          type="button"
                                          class="hm-btn danger"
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
                                        class="hm-btn"
                                        @click=${() => {
                                          this._confirmReset = true;
                                        }}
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
                                      class="hm-btn"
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
                  class="hm-btn"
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
                  class="hm-btn"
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
                  class="hm-btn"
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
        <ha-card aria-busy="true">
          <div class="hm-skeleton-stack">
            <div class="hm-skeleton-row"></div>
            <div class="hm-skeleton-row"></div>
            <div class="hm-skeleton-row"></div>
          </div>
        </ha-card>
      `;
    }

    if (error && !data) {
      return html`
        <ha-card>
          <div class="mv-error-box" role="alert">
            <span>${error}</span>
            <button type="button" class="hm-btn" @click=${() => this._widget.retry()}>
              ${tCard(COMMON_UI_I18N, lang, "retry")}
            </button>
          </div>
        </ha-card>
      `;
    }

    if (!data?.found || !data.gateway) {
      return html`
        <ha-card>
          <div class="mv-empty-state">
            <ha-icon icon="mdi:wrench-cog" aria-hidden="true"></ha-icon>
            <span>${tCard(COMMON_UI_I18N, lang, "no_units")}</span>
          </div>
        </ha-card>
      `;
    }

    const mode = this._sectionsMode();
    const overallHealthy = overallSystemHealth(data) === "healthy";
    const showOverview = mode === "all" || mode === "overview";
    const showDiagnostics = mode === "all" || mode === "diagnostics";

    const isAllMode = showOverview && showDiagnostics;

    return html`
      <ha-card>
        ${this._renderHeader(data)}
        <div class="hm-wrap ${isAllMode ? "is-all" : ""}">
          <div class="hm-col-overview">
            ${showOverview ? this._renderGatewaySection(data.gateway, overallHealthy) : nothing}
            ${
              data.units.length > 0
                ? showOverview
                  ? this._renderFiltersSection(data.filters)
                  : nothing
                : showOverview
                  ? html`
                      <div class="mv-empty-state">
                        <ha-icon icon="mdi:air-filter" aria-hidden="true"></ha-icon>
                        <span>${tCard(COMMON_UI_I18N, lang, "no_units")}</span>
                      </div>
                    `
                  : nothing
            }
          </div>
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
