/**
 * `custom:meltem-system-health-card` — Gateway Modbus link telemetry,
 * expandable unit communication health, opt-in cumulative counters, and
 * admin quick links for Meltem Modbus.
 */

import { html, LitElement, nothing, type TemplateResult } from "lit";

import { IntervalController } from "../../controllers/interval.ts";
import { WidgetDataController } from "../../controllers/widget_data.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
import {
  SYSTEM_HEALTH_CARD_I18N,
  type SystemHealthCardI18nKey,
} from "../../generated/i18n/system_health.ts";
import type {
  SystemHealthCumulativeCountersPayload,
  SystemHealthGatewayPayload,
  SystemHealthPayload,
  SystemHealthUnitPayload,
} from "../../generated/ws_types.ts";
import { formatDecimal, formatInteger, formatPercent } from "../../shared/format.ts";
import {
  MV_ALERT_STYLES,
  MV_BORDERED_LIST_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_CONFIRM_BAR_STYLES,
  MV_DISCLOSURE_STYLES,
  MV_KPI_TILE_STYLES,
  MV_STATUS_TONE_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import { showToast } from "../../toast.ts";
import type { HomeAssistant } from "../../types.ts";
import {
  chipToneClass,
  renderAlertRow,
  renderCardChromeState,
  renderCardHeader,
  renderEmptyState,
  renderEntityChip,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta, resolveCardSize, resolveGridOptions } from "../meta.ts";
import {
  buildEntityWatchKey,
  type ChipTone,
  callHaService,
  canNavigateRoom,
  dispatchMoreInfo,
  focusShadowElement,
  handleSpaLinkClick,
  resolveCardLang,
  resolveRoomHref,
  tCard,
} from "../shared.ts";
import {
  type BadgeTone,
  classifyReadGroup,
  formatAgeSeconds,
  formatRelativeAge,
  formatShortDate,
  formatWriteKeyLabel,
  type OverallHealthKind,
  overallSystemHealth,
  partitionReadGroups,
  type ReadGroupStateKind,
  readGroupLabel,
  successRateTone,
  systemHealthCardTone,
  transportLabelKey,
  type UnitHealthKind,
  unitHasFault,
  unitHealthStatus,
  writeStatusBadge,
} from "./system-health-logic.ts";
import { SYSTEM_HEALTH_CARD_STYLES } from "./system-health-styles.ts";

export interface SystemHealthCardConfig {
  type?: string;
  show_header?: boolean;
  default_expand_diagnostics?: boolean;
  room_navigation_enabled?: boolean;
  language?: string;
}

const _META = cardMeta("meltem-system-health-card");
const _WS_TYPE = "meltem_ventilation/system_health";
const _WS_SUB_TYPE = "meltem_ventilation/subscribe_system_health";

const _OVERALL_PILL_SPEC: Readonly<
  Record<
    OverallHealthKind,
    {
      tone: ChipTone;
      icon: string;
      commonKey?: CommonUiI18nKey;
      cardKey?: SystemHealthCardI18nKey;
    }
  >
> = {
  offline: { tone: "error", icon: "mdi:lan-disconnect", commonKey: "gateway_offline" },
  attention: { tone: "warn", icon: "mdi:alert-outline", cardKey: "status_attention" },
  waiting: { tone: "info", icon: "mdi:clock-outline", cardKey: "status_waiting" },
  healthy: { tone: "ok", icon: "mdi:check-circle-outline", cardKey: "status_healthy" },
};

const _UNIT_HEALTH_SPEC: Readonly<
  Record<
    UnitHealthKind,
    { tone: BadgeTone; commonKey?: CommonUiI18nKey; cardKey?: SystemHealthCardI18nKey }
  >
> = {
  offline: { tone: "error", cardKey: "unit_status_offline" },
  fault: { tone: "error", cardKey: "unit_fault_badge" },
  stale: { tone: "warn", cardKey: "status_stale" },
  ok: { tone: "ok", cardKey: "unit_status_ok" },
  unknown: { tone: "muted", commonKey: "waiting" },
};

const _READ_GROUP_STATE_SPEC: Readonly<
  Record<ReadGroupStateKind, { commonKey?: CommonUiI18nKey; cardKey?: SystemHealthCardI18nKey }>
> = {
  stale: { cardKey: "status_stale" },
  retrying: { cardKey: "group_retrying" },
  unsupported: { cardKey: "group_unsupported" },
  fresh: { cardKey: "group_fresh" },
  waiting: { commonKey: "waiting" },
};

const _UNIT_FAULT_SPECS: ReadonlyArray<{
  flag: "error_status" | "device_fault" | "value_error_status" | "rf_comm_status";
  icon: string;
  labelKey: SystemHealthCardI18nKey;
}> = [
  { flag: "error_status", icon: "mdi:alert-circle-outline", labelKey: "fault_error_status" },
  { flag: "device_fault", icon: "mdi:alert-octagon-outline", labelKey: "device_fault" },
  { flag: "value_error_status", icon: "mdi:alert-outline", labelKey: "value_error" },
  { flag: "rf_comm_status", icon: "mdi:radio-tower", labelKey: "fault_rf_comm" },
];

const _CUMULATIVE_TILE_SPECS: ReadonlyArray<{
  field: keyof Pick<
    SystemHealthCumulativeCountersPayload,
    | "modbus_attempts_total"
    | "modbus_failures_total"
    | "link_recycles_total"
    | "failed_read_groups_total"
    | "write_issues_total"
  >;
  entityKey: string;
  labelKey: SystemHealthCardI18nKey;
}> = [
  {
    field: "modbus_attempts_total",
    entityKey: "gateway_modbus_attempts_total",
    labelKey: "cumulative_attempts",
  },
  {
    field: "modbus_failures_total",
    entityKey: "gateway_modbus_failures_total",
    labelKey: "cumulative_failures",
  },
  {
    field: "link_recycles_total",
    entityKey: "gateway_link_recycles_total",
    labelKey: "cumulative_recycles",
  },
  {
    field: "failed_read_groups_total",
    entityKey: "gateway_failed_read_groups_total",
    labelKey: "cumulative_read_failures",
  },
  {
    field: "write_issues_total",
    entityKey: "gateway_write_issues_total",
    labelKey: "cumulative_write_issues",
  },
];

function _safeDomId(key: string): string {
  return key.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function _badgeChipTone(tone: BadgeTone | "subtle" | undefined): ChipTone | "subtle" | undefined {
  return tone === "muted" ? undefined : tone;
}

function _connPresentation(connected: boolean | null): {
  icon: string;
  textKey: SystemHealthCardI18nKey;
} {
  if (connected === true) return { icon: "mdi:lan-connect", textKey: "conn_connected" };
  if (connected === false) return { icon: "mdi:lan-disconnect", textKey: "conn_disconnected" };
  return { icon: "mdi:lan-pending", textKey: "conn_unknown" };
}

export class MeltemSystemHealthCard extends LitElement {
  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BORDERED_LIST_STYLES,
    MV_BUTTON_STYLES,
    MV_CHIP_STYLES,
    MV_CONFIRM_BAR_STYLES,
    MV_DISCLOSURE_STYLES,
    MV_KPI_TILE_STYLES,
    MV_STATUS_TONE_STYLES,
    SYSTEM_HEALTH_CARD_STYLES,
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

  declare private _config: SystemHealthCardConfig;
  declare private _expandedUnits: ReadonlySet<string>;
  declare private _expandedReadGroups: ReadonlySet<string>;
  declare private _cumulativeExpanded: boolean;
  declare private _confirmReset: boolean;
  declare private _resetting: boolean;
  declare private _nowMs: number;

  private readonly _widget: WidgetDataController<SystemHealthPayload>;
  private readonly _clock: IntervalController;
  private _cumulativeUserToggled = false;
  private _lastDefaultExpandDiag: boolean | undefined;
  private _resetGen = 0;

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
    this._widget = new WidgetDataController<SystemHealthPayload>(this, {
      subscribeType: _WS_SUB_TYPE,
      fallbackType: _WS_TYPE,
      getParams: () => ({
        language: resolveCardLang(this._widget.hass, this._config.language),
      }),
      getWatchKey: () => this._watchKey(),
      onData: (payload) => {
        this._nowMs = Date.now();
        if (!payload.cumulative?.reset_button_entity_id) {
          this._confirmReset = false;
        }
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
    this._resetGen += 1;
    this._resetting = false;
  }

  public setConfig(config: SystemHealthCardConfig | null | undefined): void {
    const raw = (config && typeof config === "object" ? config : {}) as SystemHealthCardConfig;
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
    return resolveCardSize(_META);
  }

  public getGridOptions(): Record<string, unknown> {
    return resolveGridOptions(_META);
  }

  private _hasVisibleRelativeTimestamps(): boolean {
    const data = this._widget.data;
    return Boolean(data?.found && data.gateway);
  }

  private _watchKey(): string {
    const data = this._widget.data;
    if (!data) return "";
    const ids: Array<string | null | undefined> = [
      ...Object.values(data.gateway?.entities ?? {}),
      ...Object.values(data.cumulative.entities),
    ];
    for (const unit of data.units) {
      ids.push(...Object.values(unit.entities));
    }
    return buildEntityWatchKey(this._widget.hass?.states, ids);
  }

  private _lang(): string {
    return resolveCardLang(this._widget.hass, this._config.language, this._widget.data?.language);
  }

  private _t(key: SystemHealthCardI18nKey, vars?: Record<string, string | number>): string {
    return tCard(SYSTEM_HEALTH_CARD_I18N, this._lang(), key, vars);
  }

  private _common(key: CommonUiI18nKey, vars?: Record<string, string | number>): string {
    return tCard(COMMON_UI_I18N, this._lang(), key, vars);
  }

  private _resolveLabel(spec: {
    commonKey?: CommonUiI18nKey;
    cardKey?: SystemHealthCardI18nKey;
  }): string {
    return spec.commonKey ? this._common(spec.commonKey) : this._t(spec.cardKey!);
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

  private _openResetConfirm(): void {
    this._confirmReset = true;
    focusShadowElement(this, ".sh-confirm-cancel");
  }

  private _cancelResetConfirm(): void {
    this._confirmReset = false;
    focusShadowElement(this, ".sh-reset-trigger");
  }

  private async _confirmResetCounters(resetEntityId: string): Promise<void> {
    const hass = this._widget.hass;
    if (!hass || this._resetting) return;
    const gen = ++this._resetGen;
    this._resetting = true;
    try {
      await callHaService(hass, "button", "press", {}, { entity_id: resetEntityId });
      if (gen !== this._resetGen || !this.isConnected) return;
      this._confirmReset = false;
      showToast(this._t("reset_toast"), { kind: "success", host: this });
      if (!this._widget.isSubscribed) {
        this._widget.invalidateWatchKey();
        void this._widget.refresh();
      }
      focusShadowElement(this, ".sh-reset-trigger");
    } catch (err) {
      if (gen !== this._resetGen || !this.isConnected) return;
      showToast(extractHaErrorMessage(err, undefined, this._lang()), {
        kind: "error",
        host: this,
      });
    } finally {
      if (gen === this._resetGen) {
        this._resetting = false;
      }
    }
  }

  private _renderNavLink(
    url: string,
    icon: string,
    label: string,
    resolveRelative = false,
  ): TemplateResult {
    return html`
      <a
        class="mv-btn-secondary"
        href=${resolveRelative ? resolveRoomHref(url) : url}
        @click=${(ev: MouseEvent) => handleSpaLinkClick(ev, url)}
      >
        <ha-icon icon=${icon} aria-hidden="true"></ha-icon>
        ${label}
      </a>
    `;
  }

  private _renderHeader(overall: OverallHealthKind): TemplateResult | typeof nothing {
    if (this._config.show_header === false) return nothing;
    const spec = _OVERALL_PILL_SPEC[overall];
    return renderCardHeader({
      icon: "mdi:heart-pulse",
      title: this._t("title"),
      titleClass: "sh-title",
      heading: true,
      trailing: renderEntityChip(this, {
        icon: spec.icon,
        label: this._resolveLabel(spec),
        tone: spec.tone,
      }),
    });
  }

  private _renderCallout(message: string | null, pos: "start" | "end"): TemplateResult {
    return html`
      <div
        class="mv-live-region sh-callout-live ${message ? "" : `is-empty is-${pos}`}"
        role="status"
        aria-live="polite"
      >
        ${
          message
            ? renderAlertRow({
                severity: "warning",
                icon: "mdi:alert-outline",
                title: message,
                extraClass: "sh-callout",
              })
            : nothing
        }
      </div>
    `;
  }

  private _renderGatewaySection(
    gw: SystemHealthGatewayPayload,
    overallHealthy: boolean,
  ): TemplateResult {
    const lang = this._lang();
    const conn = _connPresentation(gw.connected);
    const connTone: ChipTone | "subtle" =
      gw.connected === true
        ? overallHealthy
          ? "subtle"
          : "ok"
        : gw.connected === false
          ? "error"
          : "info";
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
        ? `${formatDecimal(gw.mean_response_time_ms, 0, lang)} ms`
        : "—";
    const rateText =
      gw.request_success_rate !== null ? formatPercent(gw.request_success_rate, 0, lang) : "—";
    const lastAnswerText = formatRelativeAge(gw.last_answer_iso, this._serverNow(), lang);

    const optChips: TemplateResult[] = [];
    if (gw.rf_load_current_hour !== null) {
      optChips.push(
        renderEntityChip(this, {
          icon: "mdi:radio-tower",
          label: this._t("chip_rf_load", {
            value: formatPercent(gw.rf_load_current_hour, 2, lang),
          }),
          entityId: gw.entities.gateway_rf_load_current_hour,
        }),
      );
    }
    if (gw.rf_messages_current_hour !== null) {
      optChips.push(
        renderEntityChip(this, {
          icon: "mdi:message-processing-outline",
          label: this._t("chip_rf_messages", {
            count: formatInteger(gw.rf_messages_current_hour, lang),
          }),
          entityId: gw.entities.gateway_rf_messages_current_hour,
        }),
      );
    }
    if (gw.uptime_days !== null) {
      optChips.push(
        renderEntityChip(this, {
          icon: "mdi:timer-outline",
          label: this._t("chip_uptime", { days: formatDecimal(gw.uptime_days, 1, lang) }),
          entityId: gw.entities.gateway_uptime,
        }),
      );
    }
    if (gw.backoff_seconds !== null && gw.backoff_seconds > 0) {
      optChips.push(
        renderEntityChip(this, {
          icon: "mdi:clock-alert-outline",
          label: this._t("chip_backoff", { seconds: Math.round(gw.backoff_seconds) }),
          tone: "warn",
        }),
      );
    }
    if (gw.consecutive_timeouts > 0) {
      optChips.push(
        renderEntityChip(this, {
          icon: "mdi:alert-outline",
          label: this._t("chip_timeouts", { count: formatInteger(gw.consecutive_timeouts, lang) }),
          tone: "warn",
        }),
      );
    }

    return html`
      <section class="sh-section">
        <div class="sh-section-head">
          <h3 class="sh-section-title">${this._t("gateway_heading")}</h3>
          <div class="sh-gateway-head-badges">
            <span class="mv-chip is-muted">
              ${this._t(transportLabelKey(gw.connection_type))}
            </span>
            ${renderEntityChip(this, {
              icon: conn.icon,
              label: this._t(conn.textKey),
              entityId: gw.entities.gateway_connectivity,
              tone: connTone,
            })}
          </div>
        </div>

        <div class="mv-kpi-grid sh-kpi-grid">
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

        ${optChips.length > 0 ? html`<div class="sh-chip-row">${optChips}</div>` : nothing}
        ${this._renderCallout(
          gw.last_job_error ? this._t("last_job_error", { error: gw.last_job_error }) : null,
          "end",
        )}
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
      <span class="sh-kpi-label">${label}</span>
      <span class="sh-kpi-val-row">
        ${showDot ? html`<span class="sh-kpi-dot ${tone}" aria-hidden="true"></span>` : nothing}
        <span class="mv-kpi-val">${value}</span>
      </span>
      ${sub ? html`<span class="sh-kpi-sub">${sub}</span>` : nothing}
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

  private _renderUnitsSection(units: readonly SystemHealthUnitPayload[]): TemplateResult {
    return html`
      <section class="sh-section">
        <div class="sh-section-head">
          <h3 class="sh-section-title">${this._t("units_heading")}</h3>
        </div>
        <div class="mv-bordered-list">
          ${units.map((unit) => this._renderUnitRow(unit))}
        </div>
      </section>
    `;
  }

  private _renderUnitRow(unit: SystemHealthUnitPayload): TemplateResult {
    const lang = this._lang();
    const health = unitHealthStatus(unit);
    const healthSpec = _UNIT_HEALTH_SPEC[health];
    const expanded = this._expandedUnits.has(unit.key);
    const panelId = `sh-unit-panel-${_safeDomId(unit.key)}`;
    const hasFaultFlag = unitHasFault(unit);

    return html`
      <div class="mv-bordered-row">
        <button
          type="button"
          class="sh-unit-summary"
          aria-expanded=${expanded ? "true" : "false"}
          aria-controls=${expanded ? panelId : nothing}
          @click=${() => this._toggleUnit(unit.key)}
        >
          <span class="sh-unit-left">
            <span class="sh-dot ${health}" aria-hidden="true"></span>
            <span class="sh-unit-text">
              <span class="sh-unit-name-line">
                <span class="sh-unit-name">${unit.name}</span>
                <span class="sh-unit-slave">
                  ${this._t("unit_address", { slave: unit.slave })} · ${unit.profile_label}
                </span>
              </span>
              ${
                unit.rf_signal_strength !== null || unit.rf_last_seen_age_seconds !== null
                  ? html`
                      <span class="sh-unit-sub">
                        ${
                          unit.rf_signal_strength !== null
                            ? this._t("unit_rf_rssi", {
                                rssi: formatInteger(unit.rf_signal_strength, lang),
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
            </span>
          </span>

          <span class="sh-unit-right">
            ${
              health !== "fault" && hasFaultFlag
                ? html`<span class="mv-chip is-compact is-error">${this._t("unit_fault_badge")}</span>`
                : nothing
            }
            ${
              health === "fault" && unit.data_health_stale === true
                ? html`<span class="mv-chip is-compact is-warn">${this._t("status_stale")}</span>`
                : nothing
            }
            <span class="mv-chip is-compact${chipToneClass(_badgeChipTone(healthSpec.tone))}">
              ${this._resolveLabel(healthSpec)}
            </span>
            <ha-icon
              class="sh-chevron ${expanded ? "open" : ""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </span>
        </button>

        ${expanded ? this._renderUnitDetails(unit, panelId) : nothing}
      </div>
    `;
  }

  private _renderUnitTelemetryChips(
    unit: SystemHealthUnitPayload,
    lang: string,
    nowMs: number,
  ): TemplateResult | typeof nothing {
    const chips: TemplateResult[] = [];
    for (const spec of _UNIT_FAULT_SPECS) {
      if (unit[spec.flag] === true) {
        chips.push(
          renderEntityChip(this, {
            icon: spec.icon,
            label: this._t(spec.labelKey),
            entityId: unit.entities[spec.flag],
            tone: "error",
          }),
        );
      }
    }
    if (unit.entities.connectivity) {
      const conn = _connPresentation(unit.connectivity);
      chips.push(
        renderEntityChip(this, {
          icon: conn.icon,
          label: this._t(conn.textKey),
          entityId: unit.entities.connectivity,
          tone: unit.connectivity === false ? "error" : undefined,
        }),
      );
    }
    if (unit.entities.data_health) {
      const dhKey: SystemHealthCardI18nKey =
        unit.data_health_stale === true
          ? "unit_chip_data_stale"
          : unit.data_health_stale === false
            ? "unit_chip_data_fresh"
            : "unit_chip_data_health";
      chips.push(
        renderEntityChip(this, {
          icon: "mdi:heart-pulse",
          label: this._t(dhKey),
          entityId: unit.entities.data_health,
          tone: unit.data_health_stale === true ? "warn" : undefined,
        }),
      );
    }
    if (unit.last_successful_update !== null || unit.entities.last_successful_update) {
      chips.push(
        renderEntityChip(this, {
          icon: "mdi:clock-check-outline",
          label: this._t("unit_chip_updated", {
            age: formatRelativeAge(unit.last_successful_update, nowMs, lang),
          }),
          entityId: unit.entities.last_successful_update,
        }),
      );
    }
    if (unit.rf_signal_strength !== null) {
      chips.push(
        renderEntityChip(this, {
          icon: "mdi:signal-variant",
          label: this._t("unit_rf_rssi", {
            rssi: formatInteger(unit.rf_signal_strength, lang),
          }),
          entityId: unit.entities.rf_signal_strength,
        }),
      );
    }
    if (unit.rf_last_seen_age_seconds !== null) {
      chips.push(
        renderEntityChip(this, {
          icon: "mdi:radio-tower",
          label: this._t("unit_rf_age", {
            age: formatAgeSeconds(unit.rf_last_seen_age_seconds, lang),
          }),
          entityId: unit.entities.rf_last_seen_age_seconds,
        }),
      );
    }
    return chips.length > 0 ? html`<div class="sh-chip-row">${chips}</div>` : nothing;
  }

  private _renderReadGroupsBlock(
    unit: SystemHealthUnitPayload,
    lang: string,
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
    const gridId = `sh-unit-groups-${_safeDomId(unit.key)}`;

    return html`
      <div class="sh-groups-block">
        <div class="sh-groups-head">
          <span class="sh-subhead">${this._t("read_groups_label")}</span>
          <span class="sh-groups-head-right">
            <span class="mv-chip is-compact${chipToneClass(_badgeChipTone(summaryTone))}">
              ${summaryText}
            </span>
            ${
              total > 4 && healthyGroups.length > 0
                ? html`
                    <button
                      type="button"
                      class="mv-chip sh-groups-toggle"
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
                <div id=${gridId} class="sh-group-grid">
                  ${visibleGroups.map((grp) => {
                    const cls = classifyReadGroup(grp);
                    const stateText = this._resolveLabel(_READ_GROUP_STATE_SPEC[cls.state]);
                    return html`
                      <div class="sh-group-row ${cls.isWarnRow ? "is-warn" : ""}">
                        <div class="sh-group-top">
                          <span class="sh-group-name">
                            ${readGroupLabel(grp.group, lang)}
                          </span>
                          <span class="sh-group-age">
                            ${formatRelativeAge(grp.last_successful_read, nowMs, lang)}
                          </span>
                          <span class="mv-chip is-compact${chipToneClass(_badgeChipTone(cls.tone))}">
                            ${stateText}
                          </span>
                        </div>
                        ${
                          grp.consecutive_failures > 0 || grp.last_error
                            ? html`
                                <div class="sh-group-meta">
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

  private _renderUnitDetails(unit: SystemHealthUnitPayload, panelId: string): TemplateResult {
    const lang = this._lang();
    const nowMs = this._serverNow();
    const canNav = canNavigateRoom(unit.navigation_path, this._config.room_navigation_enabled);
    const fallbackEntity =
      unit.entities.connectivity ?? unit.entities.data_health ?? unit.entities.error_status;
    const hasActions = canNav || Boolean(fallbackEntity) || Boolean(unit.device_url);

    return html`
      <div id=${panelId} class="sh-unit-details">
        ${this._renderCallout(
          unit.last_room_error ? this._t("last_room_error", { error: unit.last_room_error }) : null,
          "start",
        )}

        ${this._renderUnitTelemetryChips(unit, lang, nowMs)}
        ${this._renderReadGroupsBlock(unit, lang, nowMs)}

        <div>
          <div class="sh-subhead">${this._t("writes_label")}</div>
          ${
            unit.recent_writes.length > 0
              ? html`
                  <div class="sh-writes-list">
                    ${unit.recent_writes.map((wr) => {
                      const badge = writeStatusBadge(wr.status, lang);
                      return html`
                        <div class="sh-write-row">
                          <span>${formatWriteKeyLabel(wr.write_key, lang)}</span>
                          <span class="mv-chip is-compact${chipToneClass(_badgeChipTone(badge.tone))}">
                            ${badge.label}
                          </span>
                          ${
                            wr.last_error
                              ? html`<span class="sh-write-err">${wr.last_error}</span>`
                              : nothing
                          }
                        </div>
                      `;
                    })}
                  </div>
                `
              : html`<p class="sh-hint">${this._t("writes_none")}</p>`
          }
        </div>

        ${
          hasActions
            ? html`
                <div class="sh-detail-actions">
                  ${
                    canNav
                      ? this._renderNavLink(
                          unit.navigation_path,
                          "mdi:arrow-right",
                          this._t("open_room"),
                          true,
                        )
                      : fallbackEntity
                        ? html`
                            <button
                              type="button"
                              class="mv-btn-secondary"
                              @click=${() => dispatchMoreInfo(this, fallbackEntity)}
                            >
                              <ha-icon icon="mdi:information-outline" aria-hidden="true"></ha-icon>
                              ${this._common("open_details")}
                            </button>
                          `
                        : nothing
                  }
                  ${
                    unit.device_url
                      ? this._renderNavLink(
                          unit.device_url,
                          "mdi:cog-outline",
                          this._t("open_device"),
                        )
                      : nothing
                  }
                </div>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderCumulativeSection(data: SystemHealthPayload): TemplateResult | typeof nothing {
    const lang = this._lang();
    const cum = data.cumulative;
    const gwUrl = data.gateway?.device_url ?? null;
    if (!cum.any_enabled && !gwUrl) return nothing;
    const resetEntity = cum.reset_button_entity_id;

    const tiles = _CUMULATIVE_TILE_SPECS.flatMap((spec) => {
      const value = cum[spec.field];
      return value !== null
        ? [{ label: this._t(spec.labelKey), value, entityId: cum.entities[spec.entityKey] }]
        : [];
    });

    return html`
      <div class="mv-disclosure">
        <button
          type="button"
          class="mv-disclosure-btn"
          aria-expanded=${this._cumulativeExpanded ? "true" : "false"}
          aria-controls=${this._cumulativeExpanded ? "sh-cumulative-panel" : nothing}
          @click=${() => {
            this._cumulativeUserToggled = true;
            this._cumulativeExpanded = !this._cumulativeExpanded;
            if (!this._cumulativeExpanded) {
              this._confirmReset = false;
            }
          }}
        >
          <span class="mv-disclosure-left">
            <ha-icon icon="mdi:counter" aria-hidden="true"></ha-icon>
            <span>${this._t("cumulative_title")}</span>
          </span>
          <span class="mv-disclosure-right">
            <span class="mv-chip is-compact${cum.any_enabled ? " is-info" : ""}">
              ${this._common(cum.any_enabled ? "active" : "optional")}
            </span>
            <ha-icon
              class="sh-chevron ${this._cumulativeExpanded ? "open" : ""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </span>
        </button>

        ${
          this._cumulativeExpanded
            ? html`
                <div id="sh-cumulative-panel" class="mv-disclosure-body">
                  ${
                    cum.any_enabled
                      ? html`
                          ${
                            cum.period_started_at
                              ? html`
                                  <p class="sh-hint">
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
                                  <div class="mv-kpi-grid sh-cum-grid">
                                    ${tiles.map((tile) =>
                                      this._renderKpiTile(
                                        tile.label,
                                        formatInteger(tile.value, lang),
                                        "",
                                        "muted",
                                        tile.entityId,
                                      ),
                                    )}
                                  </div>
                                `
                              : html`<p class="sh-hint">${this._t("cumulative_no_counters_hint")}</p>`
                          }
                          ${
                            resetEntity
                              ? this._confirmReset
                                ? html`
                                    <div
                                      id="sh-reset-confirm-bar"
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
                                          class="mv-btn-secondary sh-confirm-cancel"
                                          ?disabled=${this._resetting}
                                          @click=${() => this._cancelResetConfirm()}
                                        >
                                          ${this._common("cancel")}
                                        </button>
                                        <button
                                          type="button"
                                          class="mv-btn-secondary is-danger sh-confirm-submit"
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
                                        class="mv-btn-secondary sh-reset-trigger"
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
                          <p class="sh-hint">${this._t("cumulative_disabled_hint")}</p>
                          ${
                            gwUrl
                              ? html`
                                  <div>
                                    ${this._renderNavLink(
                                      gwUrl,
                                      "mdi:cog-outline",
                                      this._t("link_gateway"),
                                    )}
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

  private _renderQuickLinks(data: SystemHealthPayload): TemplateResult | typeof nothing {
    const gwUrl = data.gateway?.device_url ?? null;
    const links: Array<{ url: string; icon: string; label: string }> = [];
    if (data.integration_url) {
      links.push({
        url: data.integration_url,
        icon: "mdi:tune",
        label: this._t("link_integration"),
      });
    }
    if (data.repairs_url) {
      links.push({
        url: data.repairs_url,
        icon: "mdi:wrench-outline",
        label: this._t("link_repairs"),
      });
    }
    if (gwUrl) {
      links.push({
        url: gwUrl,
        icon: "mdi:router-network",
        label: this._t("link_gateway"),
      });
    }
    if (links.length === 0) return nothing;
    return html`
      <div class="sh-links-footer">
        ${links.map((link) => this._renderNavLink(link.url, link.icon, link.label))}
      </div>
    `;
  }

  protected override render(): TemplateResult {
    const lang = this._lang();
    const { data, loading, error } = this._widget;
    const chrome = renderCardChromeState({
      loading,
      hasData: Boolean(data),
      error,
      lang,
      skeletonHeights: [24, 72, 72],
      onRetry: () => this._widget.retry(),
      emptyMessage: data && (!data.found || !data.gateway) ? this._common("no_units") : null,
      emptyIcon: "mdi:heart-pulse",
    });
    if (chrome || !data || !data.gateway) return chrome!;

    const overall = overallSystemHealth(data);
    const tone = systemHealthCardTone(overall);
    const overallHealthy = overall === "healthy";

    return html`
      <ha-card class="tone-${tone}">
        ${this._renderHeader(overall)}
        ${
          error
            ? html`
                <div class="sh-post-error">
                  ${renderPostLoadErrorBanner(error, this._common("retry"), () =>
                    this._widget.retry(),
                  )}
                </div>
              `
            : nothing
        }
        <div class="sh-wrap">
          <div class="sh-col-gateway">
            ${this._renderGatewaySection(data.gateway, overallHealthy)}
          </div>
          <div class="sh-col-units">
            ${
              data.units.length > 0
                ? this._renderUnitsSection(data.units)
                : renderEmptyState(this._common("no_units"), "mdi:air-filter")
            }
            ${this._renderCumulativeSection(data)}
          </div>
          ${this._renderQuickLinks(data)}
        </div>
      </ha-card>
    `;
  }
}
