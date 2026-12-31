/**
 * Pure gateway KPI, management controls, confirm dialog, and shared section
 * templates for `custom:meltem-system-health-card`.
 */

import { html, nothing, type TemplateResult } from "lit";

import type { CommonUiI18nKey } from "../../generated/i18n/common.ts";
import type { SystemHealthCardI18nKey } from "../../generated/i18n/system_health.ts";
import type {
  GatewayPairingPayload,
  SystemHealthGatewayPayload,
  SystemHealthPayload,
  SystemHealthUnitPayload,
  TransportErrorKind,
} from "../../generated/ws_types.ts";
import {
  cleanEntityId,
  formatDecimal,
  formatInteger,
  formatPercent,
  isFiniteNumber,
  safeDomId,
} from "../../shared/format.ts";
import {
  chipToneClass,
  renderAlertRow,
  renderDismissibleErrorBox,
  renderEntityChip,
  renderLiveRegion,
} from "../chrome.ts";
import {
  type ChipTone,
  canNavigateRoom,
  dispatchMoreInfo,
  handleSpaLinkClick,
  resolveRoomHref,
} from "../shared.ts";
import {
  type BadgeTone,
  formatGatewayHardwareSubtitle,
  formatRelativeAge,
  gatewayClockChipSpec,
  isPairingActive,
  isPairingResumable,
  pairingFailureKey,
  pairingStatusLabelKey,
  pairingStatusTone,
  successRateTone,
  transportErrorLabelKey,
  transportLabelKey,
  unitHealthStatus,
} from "./system-health-logic.ts";

export type LabelSpec =
  | { readonly commonKey: CommonUiI18nKey; readonly cardKey?: never }
  | { readonly cardKey: SystemHealthCardI18nKey; readonly commonKey?: never };

export type GatewayConfirmModalState =
  { readonly kind: "reboot" } | { readonly kind: "unbind"; readonly unit: SystemHealthUnitPayload };

export type GatewayActionKind = "sync_tz" | "reboot" | "unbind";

export interface SystemHealthTextHelper {
  readonly lang: string;
  readonly t: (key: SystemHealthCardI18nKey, vars?: Record<string, string | number>) => string;
  readonly common: (key: CommonUiI18nKey, vars?: Record<string, string | number>) => string;
  readonly resolveLabel: (spec: LabelSpec) => string;
  readonly scopedUnitLabel: (label: string, unitName: string) => string | undefined;
}

export function isNonNegativeFinite(value: number | null | undefined): value is number {
  return isFiniteNumber(value) && value >= 0;
}

export function isPositiveFinite(value: number | null | undefined): value is number {
  return isFiniteNumber(value) && value > 0;
}

export function cleanText(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

export function safeInternalUrl(url: string | null | undefined): string | null {
  return canNavigateRoom(url, false) ? url.trim() : null;
}

export function badgeChipTone(
  tone: BadgeTone | "subtle" | undefined,
): ChipTone | "subtle" | undefined {
  return tone === "muted" ? undefined : tone;
}

export function connPresentation(connected: boolean | null): {
  readonly icon: string;
  readonly textKey: SystemHealthCardI18nKey;
} {
  if (connected === true) return { icon: "mdi:lan-connect", textKey: "conn_connected" };
  if (connected === false) return { icon: "mdi:lan-disconnect", textKey: "conn_disconnected" };
  return { icon: "mdi:lan-pending", textKey: "conn_unknown" };
}

export function renderNavLink(
  host: HTMLElement,
  url: string,
  icon: string,
  label: string,
  options?: {
    readonly resolveRelative?: boolean;
    readonly ariaLabel?: string;
  },
): TemplateResult {
  const href = options?.resolveRelative ? resolveRoomHref(url, host) : url;
  return html`
    <a
      class="mv-btn-secondary"
      href=${href}
      aria-label=${options?.ariaLabel || nothing}
      @click=${(ev: MouseEvent) => handleSpaLinkClick(ev, url)}
    >
      <ha-icon icon=${icon} aria-hidden="true"></ha-icon>
      <span>${label}</span>
    </a>
  `;
}

export function renderKpiTile(
  host: HTMLElement,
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
  const targetEntityId = cleanEntityId(entityId);
  if (targetEntityId) {
    return html`
      <button
        type="button"
        class="mv-kpi-tile${tileToneClass}"
        @click=${() => dispatchMoreInfo(host, targetEntityId)}
      >
        ${content}
      </button>
    `;
  }
  return html`<div class="mv-kpi-tile${tileToneClass}">${content}</div>`;
}

export function renderErrorCallout(opts: {
  readonly id: string;
  readonly primaryMessage: string | null;
  readonly technicalDetail: string | null;
  readonly pos: "start" | "end";
  readonly scopeLabel?: string;
  readonly expandedErrorDetails: ReadonlySet<string>;
  readonly text: SystemHealthTextHelper;
  readonly onToggleErrorDetail: (id: string) => void;
}): TemplateResult {
  const { id, primaryMessage, technicalDetail, pos, scopeLabel, text } = opts;
  const expanded = Boolean(technicalDetail) && opts.expandedErrorDetails.has(id);
  const detailId = `sh-tech-detail-${safeDomId(id)}`;
  const toggleLabel = expanded
    ? text.t("technical_details_hide")
    : text.t("technical_details_show");
  const toggleAriaLabel = scopeLabel ? text.scopedUnitLabel(toggleLabel, scopeLabel) : undefined;

  return html`
    <div class="sh-callout-stack ${primaryMessage ? "" : `is-empty is-${pos}`}">
      <div
        class="mv-live-region sh-callout-live ${primaryMessage ? "" : "is-empty"}"
        role="status"
        aria-live="polite"
      >
        ${
          primaryMessage
            ? renderAlertRow({
                severity: "warning",
                icon: "mdi:alert-outline",
                title: primaryMessage,
                extraClass: "sh-callout",
              })
            : nothing
        }
      </div>
      ${
        primaryMessage && technicalDetail
          ? html`
              <button
                type="button"
                class="mv-chip sh-tech-toggle"
                aria-expanded=${expanded ? "true" : "false"}
                aria-controls=${expanded ? detailId : nothing}
                aria-label=${toggleAriaLabel ?? nothing}
                @click=${() => opts.onToggleErrorDetail(id)}
              >
                <span>${toggleLabel}</span>
                <ha-icon
                  class="mv-disclosure-chevron ${expanded ? "is-open" : ""}"
                  icon="mdi:chevron-down"
                  aria-hidden="true"
                ></ha-icon>
              </button>
              ${
                expanded
                  ? html`<div id=${detailId} class="sh-tech-detail">${technicalDetail}</div>`
                  : nothing
              }
            `
          : nothing
      }
    </div>
  `;
}

export function renderResolvedErrorCallout(opts: {
  readonly id: string;
  readonly kind: TransportErrorKind | null | undefined;
  readonly rawError: string | null | undefined;
  readonly scope: "gateway" | "unit";
  readonly fallbackKey: "last_job_error" | "last_room_error";
  readonly pos: "start" | "end";
  readonly scopeLabel?: string;
  readonly expandedErrorDetails: ReadonlySet<string>;
  readonly text: SystemHealthTextHelper;
  readonly onToggleErrorDetail: (id: string) => void;
}): TemplateResult {
  const raw = cleanText(opts.rawError);
  const labelKey = transportErrorLabelKey(opts.kind, opts.scope);
  let primaryMessage: string | null = null;
  let technicalDetail: string | null = null;
  if (labelKey) {
    primaryMessage = opts.text.t(labelKey);
    technicalDetail = raw && raw !== primaryMessage ? raw : null;
  } else if (raw) {
    primaryMessage = opts.text.t(opts.fallbackKey, { error: raw });
  }
  return renderErrorCallout({
    id: opts.id,
    primaryMessage,
    technicalDetail,
    pos: opts.pos,
    scopeLabel: opts.scopeLabel,
    expandedErrorDetails: opts.expandedErrorDetails,
    text: opts.text,
    onToggleErrorDetail: opts.onToggleErrorDetail,
  });
}

function _renderGatewayOptionalChips(
  host: HTMLElement,
  gw: SystemHealthGatewayPayload,
  text: SystemHealthTextHelper,
): TemplateResult | typeof nothing {
  const { lang } = text;
  const optChips: TemplateResult[] = [];
  if (isNonNegativeFinite(gw.rf_load_current_hour)) {
    optChips.push(
      renderEntityChip(host, {
        icon: "mdi:radio-tower",
        label: text.t("chip_rf_load", {
          value: formatPercent(gw.rf_load_current_hour, 2, lang),
        }),
        entityId: gw.entities.gateway_rf_load_current_hour,
      }),
    );
  }
  if (isNonNegativeFinite(gw.rf_messages_current_hour)) {
    optChips.push(
      renderEntityChip(host, {
        icon: "mdi:message-processing-outline",
        label: text.t("chip_rf_messages", {
          count: formatInteger(gw.rf_messages_current_hour, lang),
        }),
        entityId: gw.entities.gateway_rf_messages_current_hour,
      }),
    );
  }
  if (isPositiveFinite(gw.backoff_seconds)) {
    optChips.push(
      renderEntityChip(host, {
        icon: "mdi:clock-alert-outline",
        label: text.t("chip_backoff", {
          seconds: formatInteger(Math.max(1, Math.round(gw.backoff_seconds)), lang),
        }),
        tone: "warn",
      }),
    );
  }
  if (isPositiveFinite(gw.consecutive_timeouts)) {
    optChips.push(
      renderEntityChip(host, {
        icon: "mdi:alert-outline",
        label: text.t("chip_timeouts", { count: formatInteger(gw.consecutive_timeouts, lang) }),
        tone: "warn",
      }),
    );
  }
  return optChips.length > 0 ? html`<div class="sh-chip-row">${optChips}</div>` : nothing;
}

export interface GatewaySectionOptions {
  readonly host: HTMLElement;
  readonly gw: SystemHealthGatewayPayload;
  readonly overallHealthy: boolean;
  readonly units: readonly SystemHealthUnitPayload[];
  readonly showHeader: boolean;
  readonly serverNowMs: number;
  readonly expandedErrorDetails: ReadonlySet<string>;
  readonly text: SystemHealthTextHelper;
  readonly onToggleErrorDetail: (id: string) => void;
}

export function renderGatewaySection(opts: GatewaySectionOptions): TemplateResult {
  const { host, gw, overallHealthy, units, showHeader, serverNowMs, text } = opts;
  const { lang } = text;
  const gwOffline = gw.connected === false;
  const omitDisconnectedChip = showHeader && gwOffline;
  const conn = connPresentation(gw.connected);
  const connTone: ChipTone | "subtle" =
    gw.connected === true ? (overallHealthy ? "subtle" : "ok") : gwOffline ? "error" : "info";
  const rateTone: BadgeTone = gwOffline ? "muted" : successRateTone(gw.request_success_rate);
  const hasUnitCounts =
    isNonNegativeFinite(gw.configured_unit_count) && isNonNegativeFinite(gw.available_unit_count);
  const hasOfflineOrFaultUnit = units.some((unit) => {
    const status = unitHealthStatus(unit, gwOffline);
    return status === "offline" || status === "fault";
  });
  const calmInitUnitsKpi = !gwOffline && gw.initializing === true && !hasOfflineOrFaultUnit;
  const unitsTone: BadgeTone =
    gwOffline || !hasUnitCounts || gw.configured_unit_count === 0
      ? "muted"
      : gw.available_unit_count < gw.configured_unit_count
        ? calmInitUnitsKpi
          ? "muted"
          : "warn"
        : "ok";
  const unitsValue = hasUnitCounts
    ? `${formatInteger(gw.available_unit_count, lang)}/${formatInteger(gw.configured_unit_count, lang)}`
    : "—";
  const unitsSub =
    hasUnitCounts &&
    isNonNegativeFinite(gw.reported_device_count) &&
    gw.reported_device_count !== gw.configured_unit_count
      ? text.t("kpi_units_reported", {
          reported: formatInteger(gw.reported_device_count, lang),
        })
      : "";
  const respText = isNonNegativeFinite(gw.mean_response_time_ms)
    ? `${formatInteger(gw.mean_response_time_ms, lang)}\u00a0ms`
    : "—";
  const rateText = formatPercent(gw.request_success_rate, 0, lang);
  const lastAnswerText = formatRelativeAge(gw.last_answer_iso, serverNowMs, lang);
  const hasUptime = isNonNegativeFinite(gw.uptime_days);
  const uptimeSub = hasUptime
    ? text.t("chip_uptime", { days: formatDecimal(gw.uptime_days, 1, lang) })
    : "";
  const lastAnswerEntity =
    cleanEntityId(gw.entities.gateway_last_answer) ??
    (hasUptime ? cleanEntityId(gw.entities.gateway_uptime) : null);
  const hwSubtitle = formatGatewayHardwareSubtitle(gw, lang);
  const clockSpec = gatewayClockChipSpec(gw.clock_status);

  return html`
    <section class="sh-section" aria-labelledby="sh-gateway-heading">
      <div class="sh-section-head">
        <div class="sh-section-title-group">
          <h3 id="sh-gateway-heading" class="sh-section-title">${text.t("gateway_heading")}</h3>
          ${hwSubtitle ? html`<span class="sh-gw-hw-sub">${hwSubtitle}</span>` : nothing}
        </div>
        <div class="sh-gateway-head-badges">
          <span class="mv-chip is-muted">
            ${text.t(transportLabelKey(gw.connection_type))}
          </span>
          ${
            clockSpec
              ? renderEntityChip(host, {
                  icon: clockSpec.icon,
                  label: text.t(clockSpec.labelKey),
                  tone: clockSpec.tone === "ok" && overallHealthy ? "subtle" : clockSpec.tone,
                })
              : nothing
          }
          ${
            omitDisconnectedChip
              ? nothing
              : renderEntityChip(host, {
                  icon: conn.icon,
                  label: text.t(conn.textKey),
                  entityId: gw.entities.gateway_connectivity,
                  tone: connTone,
                })
          }
        </div>
      </div>

      <div class="mv-kpi-grid sh-kpi-grid">
        ${renderKpiTile(
          host,
          text.t("kpi_units"),
          unitsValue,
          unitsSub,
          unitsTone,
          gw.entities.gateway_connected_devices,
        )}
        ${renderKpiTile(
          host,
          text.t("kpi_response_time"),
          respText,
          "",
          "muted",
          gw.entities.gateway_response_time,
        )}
        ${renderKpiTile(
          host,
          text.t("kpi_success_rate"),
          rateText,
          "",
          rateTone,
          gw.entities.gateway_success_rate,
        )}
        ${renderKpiTile(
          host,
          text.t("kpi_last_answer"),
          lastAnswerText,
          uptimeSub,
          "muted",
          lastAnswerEntity ?? undefined,
        )}
      </div>

      ${_renderGatewayOptionalChips(host, gw, text)}
      ${renderResolvedErrorCallout({
        id: "gateway",
        kind: gw.last_job_error_kind,
        rawError: gw.last_job_error,
        scope: "gateway",
        fallbackKey: "last_job_error",
        pos: "end",
        scopeLabel: text.t("gateway_heading"),
        expandedErrorDetails: opts.expandedErrorDetails,
        text,
        onToggleErrorDetail: opts.onToggleErrorDetail,
      })}
    </section>
  `;
}

export interface GatewayManagementOptions {
  readonly data: SystemHealthPayload;
  readonly gw: SystemHealthGatewayPayload;
  readonly holdingOver: boolean;
  readonly expanded: boolean;
  readonly actionBusy: boolean;
  readonly actionKind: GatewayActionKind | null;
  readonly actionError: string | null;
  readonly hasConfirmModal: boolean;
  readonly acknowledgedPairingFailureKey: string | null;
  readonly text: SystemHealthTextHelper;
  readonly onToggle: () => void;
  readonly onOpenPairing: () => void;
  readonly onSyncGatewayTime: (entryId: string | null) => void;
  readonly onOpenRebootConfirm: () => void;
  readonly onDismissActionError: () => void;
}

export function renderGatewayManagementSection(
  opts: GatewayManagementOptions,
): TemplateResult | typeof nothing {
  const {
    data,
    gw,
    holdingOver,
    expanded,
    actionBusy,
    actionKind,
    actionError,
    hasConfirmModal,
    acknowledgedPairingFailureKey,
    text,
  } = opts;
  if (!data.can_manage_gateway) return nothing;
  const { lang } = text;
  const pairing: GatewayPairingPayload | null = data.pairing;
  const resumable = isPairingResumable(pairing);
  const failureKey = pairingFailureKey(pairing);
  const hasUnackedFailure = failureKey !== null && failureKey !== acknowledgedPairingFailureKey;
  const showPairingStatus = (resumable || hasUnackedFailure) && pairing !== null;
  const pairingActive = isPairingActive(pairing);
  const selfTestRunning = data.self_test?.status === "running";
  const gatewayOffline = gw.connected === false;
  const freeSlots = isNonNegativeFinite(gw.free_slot_count) ? gw.free_slot_count : 0;
  const maxUnits = isPositiveFinite(gw.max_units) ? gw.max_units : 15;
  const pairingBadgeTone = showPairingStatus ? pairingStatusTone(pairing.status) : undefined;
  const pairingBadgeText = showPairingStatus ? text.t(pairingStatusLabelKey(pairing.status)) : null;
  const pairDisabled =
    holdingOver ||
    actionBusy ||
    selfTestRunning ||
    gatewayOffline ||
    (!showPairingStatus && freeSlots === 0);
  const otherActionsDisabled =
    holdingOver || actionBusy || selfTestRunning || gatewayOffline || pairingActive;

  return html`
    <div class="mv-disclosure sh-disclosure">
      <button
        type="button"
        class="mv-disclosure-btn sh-gw-mgmt-toggle"
        aria-expanded=${expanded ? "true" : "false"}
        aria-controls=${expanded ? "sh-gw-mgmt-panel" : nothing}
        @click=${opts.onToggle}
      >
        <span class="mv-disclosure-left">
          <ha-icon icon="mdi:router-wireless-settings" aria-hidden="true"></ha-icon>
          <span>${text.t("gateway_mgmt_title")}</span>
        </span>
        <span class="mv-disclosure-right">
          ${
            pairingBadgeText
              ? html`
                  <span class="mv-chip is-compact${chipToneClass(badgeChipTone(pairingBadgeTone))}">
                    ${pairingBadgeText}
                  </span>
                `
              : html`
                  <span class="mv-chip is-compact is-muted">
                    ${text.t("gateway_mgmt_slots", {
                      free: formatInteger(freeSlots, lang),
                      max: formatInteger(maxUnits, lang),
                    })}
                  </span>
                `
          }
          <ha-icon
            class="sh-chevron ${expanded ? "open" : ""}"
            icon="mdi:chevron-down"
            aria-hidden="true"
          ></ha-icon>
        </span>
      </button>

      ${
        expanded
          ? html`
              <div id="sh-gw-mgmt-panel" class="mv-disclosure-body">
                <p class="sh-hint">${text.t("gateway_mgmt_hint")}</p>
                ${
                  selfTestRunning
                    ? html`<p class="sh-hint">${text.t("gateway_mgmt_selftest_blocked")}</p>`
                    : nothing
                }
                <div class="sh-gw-mgmt-actions">
                  <button
                    type="button"
                    class="mv-btn-primary sh-gw-mgmt-pair"
                    ?disabled=${pairDisabled}
                    @click=${opts.onOpenPairing}
                  >
                    <ha-icon
                      icon=${showPairingStatus ? "mdi:radio-tower" : "mdi:plus-circle-outline"}
                      aria-hidden="true"
                    ></ha-icon>
                    <span>
                      ${
                        showPairingStatus && pairingBadgeText
                          ? text.t("gateway_mgmt_resume_pairing", {
                              status: pairingBadgeText,
                            })
                          : text.t("gateway_mgmt_pair_btn")
                      }
                    </span>
                  </button>
                  <button
                    type="button"
                    class="mv-btn-secondary"
                    data-action="sync-tz"
                    ?disabled=${otherActionsDisabled}
                    aria-busy=${actionKind === "sync_tz" ? "true" : nothing}
                    @click=${() => opts.onSyncGatewayTime(data.entry_id)}
                  >
                    <ha-icon icon="mdi:clock-sync-outline" aria-hidden="true"></ha-icon>
                    <span>
                      ${text.t(
                        actionKind === "sync_tz"
                          ? "gateway_mgmt_syncing_tz"
                          : "gateway_mgmt_sync_tz_btn",
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    class="mv-btn-secondary is-danger"
                    data-action="reboot"
                    ?disabled=${otherActionsDisabled}
                    aria-busy=${actionKind === "reboot" ? "true" : nothing}
                    @click=${opts.onOpenRebootConfirm}
                  >
                    <ha-icon icon="mdi:restart" aria-hidden="true"></ha-icon>
                    <span>
                      ${text.t(
                        actionKind === "reboot"
                          ? "gateway_mgmt_rebooting"
                          : "gateway_mgmt_reboot_btn",
                      )}
                    </span>
                  </button>
                </div>
                ${renderLiveRegion({
                  content:
                    actionError && !hasConfirmModal
                      ? renderDismissibleErrorBox(
                          actionError,
                          text.common("close"),
                          opts.onDismissActionError,
                          null,
                        )
                      : nothing,
                  role: "alert",
                  politeness: "assertive",
                  extraClass: "sh-gw-mgmt-error",
                })}
              </div>
            `
          : nothing
      }
    </div>
  `;
}

export interface GatewayConfirmModalOptions {
  readonly entryId: string | null;
  readonly modal: GatewayConfirmModalState | null;
  readonly actionBusy: boolean;
  readonly actionKind: GatewayActionKind | null;
  readonly actionError: string | null;
  readonly text: SystemHealthTextHelper;
  readonly onCancelDialog: (ev: Event) => void;
  readonly onCloseDialog: () => void;
  readonly onCloseModal: () => void;
  readonly onConfirmModal: (entryId: string | null) => void;
  readonly onDismissModalError: () => void;
}

export function renderGatewayConfirmModal(opts: GatewayConfirmModalOptions): TemplateResult {
  const { entryId, modal, actionBusy, actionKind, actionError, text } = opts;
  const { lang } = text;
  const title =
    modal?.kind === "reboot"
      ? text.t("gateway_mgmt_reboot_title")
      : modal?.kind === "unbind"
        ? text.t("unit_unbind_title", { unit: modal.unit.name })
        : "";
  const body =
    modal?.kind === "reboot"
      ? text.t("gateway_mgmt_reboot_body")
      : modal?.kind === "unbind"
        ? text.t("unit_unbind_body", {
            unit: modal.unit.name,
            address: text.t("unit_address", { slave: formatInteger(modal.unit.slave, lang) }),
          })
        : "";
  const confirmLabel =
    modal?.kind === "reboot"
      ? text.t(actionKind === "reboot" ? "gateway_mgmt_rebooting" : "gateway_mgmt_reboot_confirm")
      : modal?.kind === "unbind"
        ? text.t(actionKind === "unbind" ? "unit_unbind_busy" : "unit_unbind_confirm")
        : "";

  return html`
    <dialog
      class="mv-dialog sh-confirm-dialog"
      aria-labelledby=${modal ? "sh-confirm-dialog-title" : nothing}
      aria-describedby=${modal ? "sh-confirm-dialog-body" : nothing}
      @cancel=${opts.onCancelDialog}
      @close=${opts.onCloseDialog}
    >
      ${
        modal
          ? html`
              <div class="mv-dialog-surface">
                <h1 id="sh-confirm-dialog-title" class="mv-dialog-title">${title}</h1>
                <p id="sh-confirm-dialog-body" class="mv-dialog-body">${body}</p>
                ${renderLiveRegion({
                  content: actionError
                    ? renderDismissibleErrorBox(
                        actionError,
                        text.common("close"),
                        opts.onDismissModalError,
                        null,
                      )
                    : nothing,
                  role: "alert",
                  politeness: "assertive",
                  extraClass: "sh-dialog-error",
                })}
                <div class="mv-dialog-actions">
                  <button
                    type="button"
                    class="mv-btn-secondary sh-dialog-cancel"
                    ?autofocus=${true}
                    ?disabled=${actionBusy}
                    @click=${opts.onCloseModal}
                  >
                    ${text.common("cancel")}
                  </button>
                  <button
                    type="button"
                    class="mv-btn-secondary is-danger"
                    data-action="confirm-modal"
                    ?disabled=${actionBusy}
                    aria-busy=${actionBusy ? "true" : nothing}
                    @click=${() => opts.onConfirmModal(entryId)}
                  >
                    ${confirmLabel}
                  </button>
                </div>
              </div>
            `
          : nothing
      }
    </dialog>
  `;
}
