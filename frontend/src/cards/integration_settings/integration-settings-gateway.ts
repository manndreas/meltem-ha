/**
 * Pure gateway management, paired-units unbind list, confirmation dialog,
 * reload banner, and open-source support footer templates for
 * `custom:meltem-integration-settings-card`.
 */

import { html, nothing, type TemplateResult } from "lit";

import type { CommonUiI18nKey } from "../../generated/i18n/common.ts";
import type { IntegrationSettingsCardI18nKey } from "../../generated/i18n/integration_settings.ts";
import { formatDashSep, formatInteger } from "../../shared/format.ts";
import type {
  GatewayPairingPayload,
  IntegrationSettingsPayload,
  IntegrationSettingsRoomPayload,
} from "../../types.ts";
import {
  chipToneClass,
  renderAlertRow,
  renderDismissibleErrorBox,
  renderExternalLink,
  renderLiveRegion,
} from "../chrome.ts";
import {
  type BadgeTone,
  formatGatewayHardwareSubtitle,
  gatewayClockChipSpec,
  isPairingActive,
} from "../gateway_status.ts";
import {
  isPairingResumable,
  pairingFailureKey,
  pairingStatusLabelKey,
  pairingStatusTone,
} from "./gateway-pairing-logic.ts";

const _SUPPORT_SPONSORS_URL = "https://github.com/sponsors/manndreas";
const _SUPPORT_KOFI_URL = "https://ko-fi.com/manndreas";

export type GatewayActionKind = "sync_tz" | "reboot" | "unbind";

export type GatewayConfirmModalState =
  | { readonly kind: "reboot" }
  | { readonly kind: "unbind"; readonly unit: { readonly name: string; readonly slave: number } };

export interface GatewayPairingBadge {
  readonly label: string;
  readonly tone: BadgeTone;
}

export type IntegrationSettingsT = (
  key: IntegrationSettingsCardI18nKey,
  vars?: Readonly<Record<string, string | number>>,
) => string;

export type CommonT = (
  key: CommonUiI18nKey,
  vars?: Readonly<Record<string, string | number>>,
) => string;

export interface GatewayManagementRenderContext {
  readonly uid: string;
  readonly lang: string;
  readonly payload: IntegrationSettingsPayload;
  readonly rooms: readonly IntegrationSettingsRoomPayload[];
  readonly holdingOver: boolean;
  readonly pairedUnitsExpanded: boolean;
  readonly actionBusy: boolean;
  readonly actionKind: GatewayActionKind | null;
  readonly actionError: string | null;
  readonly hasConfirmModal: boolean;
  readonly acknowledgedPairingFailureKey: string | null;
  readonly t: IntegrationSettingsT;
  readonly tc: CommonT;
  readonly onTogglePairedUnits: () => void;
  readonly onOpenPairing: () => void;
  readonly onSyncGatewayTime: (entryId: string | null) => void;
  readonly onOpenRebootConfirm: () => void;
  readonly onOpenUnbindModal: (unit: { readonly name: string; readonly slave: number }) => void;
  readonly onDismissActionError: () => void;
}

export interface GatewayConfirmModalOptions {
  readonly entryId: string | null;
  readonly lang: string;
  readonly modal: GatewayConfirmModalState | null;
  readonly actionBusy: boolean;
  readonly actionKind: GatewayActionKind | null;
  readonly actionError: string | null;
  readonly t: IntegrationSettingsT;
  readonly tc: CommonT;
  readonly onCancelDialog: (ev: Event) => void;
  readonly onCloseDialog: () => void;
  readonly onCloseModal: () => void;
  readonly onConfirmModal: (entryId: string | null) => void;
  readonly onDismissModalError: () => void;
}

/** Return the active or unacknowledged-failure pairing status badge, or `null` when idle. */
export function resolveActivePairingBadge(
  pairing: Readonly<GatewayPairingPayload> | null | undefined,
  acknowledgedFailureKey: string | null,
  t: IntegrationSettingsT,
): GatewayPairingBadge | null {
  if (!pairing) return null;
  const resumable = isPairingResumable(pairing);
  const failureKey = pairingFailureKey(pairing);
  const hasUnackedFailure = failureKey !== null && failureKey !== acknowledgedFailureKey;
  if (!resumable && !hasUnackedFailure) return null;
  return {
    label: t(pairingStatusLabelKey(pairing.status)),
    tone: pairingStatusTone(pairing.status),
  };
}

function _chipClassForTone(tone: BadgeTone): string {
  return chipToneClass(tone === "muted" ? undefined : tone);
}

function _renderGatewayActionButtons(opts: {
  readonly entryId: string | null;
  readonly isEmptyGateway: boolean;
  readonly pairingBadge: GatewayPairingBadge | null;
  readonly pairDisabled: boolean;
  readonly otherActionsDisabled: boolean;
  readonly actionKind: GatewayActionKind | null;
  readonly t: IntegrationSettingsT;
  readonly onOpenPairing: () => void;
  readonly onSyncGatewayTime: (entryId: string | null) => void;
  readonly onOpenRebootConfirm: () => void;
}): TemplateResult {
  const {
    entryId,
    isEmptyGateway,
    pairingBadge,
    pairDisabled,
    otherActionsDisabled,
    actionKind,
    t,
  } = opts;
  const pairLabel = pairingBadge
    ? t("gateway_mgmt_resume_pairing", { status: pairingBadge.label })
    : t(isEmptyGateway ? "gateway_mgmt_pair_first_btn" : "gateway_mgmt_pair_btn");

  return html`
    <div class="ig-gw-actions">
      <button
        type="button"
        class="mv-btn-primary ig-gw-pair-btn"
        data-action=${isEmptyGateway ? "pair-first" : "pair"}
        ?disabled=${pairDisabled}
        @click=${opts.onOpenPairing}
      >
        <ha-icon
          icon=${pairingBadge ? "mdi:radio-tower" : "mdi:plus-circle-outline"}
          aria-hidden="true"
        ></ha-icon>
        <span>${pairLabel}</span>
      </button>
      <button
        type="button"
        class="mv-btn-secondary"
        data-action="sync-tz"
        ?disabled=${otherActionsDisabled}
        aria-busy=${actionKind === "sync_tz" ? "true" : nothing}
        @click=${() => opts.onSyncGatewayTime(entryId)}
      >
        <ha-icon icon="mdi:update" aria-hidden="true"></ha-icon>
        <span>
          ${t(actionKind === "sync_tz" ? "gateway_mgmt_syncing_tz" : "gateway_mgmt_sync_tz_btn")}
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
          ${t(actionKind === "reboot" ? "gateway_mgmt_rebooting" : "gateway_mgmt_reboot_btn")}
        </span>
      </button>
    </div>
  `;
}

/** Render gateway management, pairing actions, and paired-units unbind disclosure. */
export function renderGatewayManagementBlock(
  ctx: GatewayManagementRenderContext,
): TemplateResult | typeof nothing {
  const { payload, rooms, holdingOver, actionBusy, actionKind, actionError, lang, t, tc } = ctx;
  const gw = payload.gateway;
  if (!payload.can_manage || !gw) return nothing;

  const pairingBadge = resolveActivePairingBadge(
    payload.pairing,
    ctx.acknowledgedPairingFailureKey,
    t,
  );
  const pairingActive = isPairingActive(payload.pairing);
  const gatewayOffline = gw.connected === false;
  const selfTestRunning = gw.self_test_running;
  const pairDisabled =
    holdingOver ||
    actionBusy ||
    selfTestRunning ||
    gatewayOffline ||
    (!pairingBadge && gw.free_slot_count === 0);
  const otherActionsDisabled =
    holdingOver || actionBusy || selfTestRunning || gatewayOffline || pairingActive;

  const hwSubtitle = formatGatewayHardwareSubtitle(gw, lang);
  const clockSpec = gatewayClockChipSpec(gw.clock_status);
  const isEmptyGateway = rooms.length === 0;

  const errorRegion = renderLiveRegion({
    content:
      actionError && !ctx.hasConfirmModal
        ? renderDismissibleErrorBox(actionError, tc("close"), ctx.onDismissActionError, null)
        : nothing,
    role: "alert",
    politeness: "assertive",
    extraClass: "ig-gw-action-error",
  });

  const actionButtons = _renderGatewayActionButtons({
    entryId: payload.entry_id,
    isEmptyGateway,
    pairingBadge,
    pairDisabled,
    otherActionsDisabled,
    actionKind,
    t,
    onOpenPairing: ctx.onOpenPairing,
    onSyncGatewayTime: ctx.onSyncGatewayTime,
    onOpenRebootConfirm: ctx.onOpenRebootConfirm,
  });

  const clockAlertKey: IntegrationSettingsCardI18nKey | null =
    gw.clock_status === "no_ntp"
      ? "gateway_clock_alert_no_ntp"
      : gw.clock_status === "tz_mismatch"
        ? "gateway_clock_alert_tz_mismatch"
        : gw.clock_status === "clock_drift"
          ? "gateway_clock_alert_clock_drift"
          : null;
  const clockAlert =
    !gatewayOffline && clockAlertKey
      ? renderAlertRow({
          severity: "warning",
          icon: "mdi:clock-alert-outline",
          title: t(clockAlertKey),
        })
      : nothing;

  const statusNote = gatewayOffline
    ? html`<p class="ig-hint">${t("gateway_mgmt_offline_hint")}</p>`
    : selfTestRunning
      ? html`<p class="ig-hint">${t("gateway_mgmt_selftest_blocked")}</p>`
      : nothing;

  if (isEmptyGateway) {
    return html`
      <div class="ig-gw-empty-onboarding">
        <div class="ig-gw-empty-head">
          <div class="ig-gw-empty-title-wrap">
            <ha-icon icon="mdi:radio-tower" aria-hidden="true"></ha-icon>
            <h4 class="ig-gw-empty-title">${t("empty_units_onboarding_title")}</h4>
          </div>
          ${
            clockSpec || pairingBadge
              ? html`
                  <div class="ig-gw-chips">
                    ${
                      clockSpec
                        ? html`
                            <span class="mv-chip is-compact${_chipClassForTone(clockSpec.tone)}">
                              <ha-icon icon=${clockSpec.icon} aria-hidden="true"></ha-icon>
                              <span>${tc(clockSpec.labelKey)}</span>
                            </span>
                          `
                        : nothing
                    }
                    ${
                      pairingBadge
                        ? html`
                            <span class="mv-chip is-compact${_chipClassForTone(pairingBadge.tone)}">
                              ${pairingBadge.label}
                            </span>
                          `
                        : nothing
                    }
                  </div>
                `
              : nothing
          }
        </div>
        ${hwSubtitle ? html`<span class="ig-gw-hw-sub">${hwSubtitle}</span>` : nothing}
        <p class="ig-hint">${t("empty_units_onboarding_body")}</p>
        ${clockAlert}
        ${statusNote}
        ${actionButtons}
        ${errorRegion}
      </div>
    `;
  }

  const pairedListId = `${ctx.uid}-paired-units-list`;
  const countLabel =
    rooms.length === 1
      ? t("gateway_mgmt_paired_units_count_one")
      : t("gateway_mgmt_paired_units_count", { count: formatInteger(rooms.length, lang) });
  const unbindFullLabel = t("unit_unbind_btn");

  return html`
    <div class="ig-gw-mgmt">
      <div class="ig-gw-head">
        <div class="ig-gw-head-copy">
          <span class="ig-subheading">${t("gateway_mgmt_title")}</span>
          ${hwSubtitle ? html`<span class="ig-gw-hw-sub">${hwSubtitle}</span>` : nothing}
        </div>
        <div class="ig-gw-chips">
          ${
            clockSpec
              ? html`
                  <span class="mv-chip is-compact${_chipClassForTone(clockSpec.tone)}">
                    <ha-icon icon=${clockSpec.icon} aria-hidden="true"></ha-icon>
                    <span>${tc(clockSpec.labelKey)}</span>
                  </span>
                `
              : nothing
          }
          ${
            pairingBadge
              ? html`
                  <span class="mv-chip is-compact${_chipClassForTone(pairingBadge.tone)}">
                    ${pairingBadge.label}
                  </span>
                `
              : html`
                  <span class="mv-chip is-compact is-muted">
                    ${t("gateway_mgmt_slots", {
                      free: formatInteger(gw.free_slot_count, lang),
                      max: formatInteger(gw.max_units, lang),
                    })}
                  </span>
                `
          }
        </div>
      </div>

      <p class="ig-hint">${t("gateway_mgmt_hint")}</p>
      ${clockAlert}
      ${statusNote}
      ${actionButtons}
      ${errorRegion}

      <div class="ig-paired-disclosure">
        <button
          type="button"
          class="ig-paired-toggle"
          aria-expanded=${ctx.pairedUnitsExpanded ? "true" : "false"}
          aria-controls=${ctx.pairedUnitsExpanded ? pairedListId : nothing}
          @click=${ctx.onTogglePairedUnits}
        >
          <span class="ig-paired-toggle-lead">
            <ha-icon icon="mdi:link-variant" aria-hidden="true"></ha-icon>
            <span>${t("gateway_mgmt_paired_units")}</span>
          </span>
          <span class="ig-paired-toggle-trail">
            <span class="mv-chip is-compact is-muted">${countLabel}</span>
            <ha-icon
              class="ig-chevron ${ctx.pairedUnitsExpanded ? "is-open" : ""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </span>
        </button>

        ${
          ctx.pairedUnitsExpanded
            ? html`
                <div id=${pairedListId} class="ig-paired-list" role="list">
                  ${rooms.map((room) => {
                    const address = tc("unit_address", { slave: formatInteger(room.slave, lang) });
                    const meta = [room.profile_label, address].filter(Boolean).join(" · ");
                    return html`
                      <div class="ig-paired-row" role="listitem">
                        <div class="ig-paired-info">
                          <span class="ig-room-name">${room.name}</span>
                          <span class="ig-room-meta">${meta}</span>
                        </div>
                        <button
                          type="button"
                          class="mv-btn-secondary is-danger ig-paired-unbind-btn"
                          data-action="unbind"
                          ?disabled=${otherActionsDisabled}
                          aria-label="${unbindFullLabel}${formatDashSep(lang)}${room.name}"
                          @click=${() =>
                            ctx.onOpenUnbindModal({ name: room.name, slave: room.slave })}
                        >
                          <ha-icon icon="mdi:link-variant-off" aria-hidden="true"></ha-icon>
                          <span>${t("unit_unbind_short_btn")}</span>
                        </button>
                      </div>
                    `;
                  })}
                </div>
              `
            : nothing
        }
      </div>
    </div>
  `;
}

/** Render the native `<dialog>` confirmation modal for gateway reboot and unit unbind. */
export function renderGatewayConfirmModal(opts: GatewayConfirmModalOptions): TemplateResult {
  const { entryId, lang, modal, actionBusy, actionKind, actionError, t, tc } = opts;
  const title =
    modal?.kind === "reboot"
      ? t("gateway_mgmt_reboot_title")
      : modal?.kind === "unbind"
        ? t("unit_unbind_title", { unit: modal.unit.name })
        : "";
  const body =
    modal?.kind === "reboot"
      ? t("gateway_mgmt_reboot_body")
      : modal?.kind === "unbind"
        ? t("unit_unbind_body", {
            unit: modal.unit.name,
            address: tc("unit_address", { slave: formatInteger(modal.unit.slave, lang) }),
          })
        : "";
  const confirmLabel =
    modal?.kind === "reboot"
      ? t(actionKind === "reboot" ? "gateway_mgmt_rebooting" : "gateway_mgmt_reboot_confirm")
      : modal?.kind === "unbind"
        ? t(actionKind === "unbind" ? "unit_unbind_busy" : "unit_unbind_confirm")
        : "";

  return html`
    <dialog
      class="mv-dialog ig-confirm-dialog"
      closedby=${actionBusy ? "none" : "any"}
      aria-labelledby=${modal ? "ig-confirm-dialog-title" : nothing}
      aria-describedby=${modal ? "ig-confirm-dialog-body" : nothing}
      @cancel=${opts.onCancelDialog}
      @close=${opts.onCloseDialog}
    >
      ${
        modal
          ? html`
              <div class="mv-dialog-surface">
                <div class="mv-dialog-header">
                  <h1 id="ig-confirm-dialog-title" class="mv-dialog-title">${title}</h1>
                </div>
                <div class="mv-dialog-body">
                  <p id="ig-confirm-dialog-body" class="mv-dialog-body-text">${body}</p>
                  ${
                    modal.kind === "reboot" && actionBusy && actionKind === "reboot"
                      ? renderAlertRow({
                          severity: "info",
                          icon: "mdi:progress-clock",
                          title: t("gateway_mgmt_reboot_progress"),
                        })
                      : nothing
                  }
                  ${renderLiveRegion({
                    content: actionError
                      ? renderDismissibleErrorBox(
                          actionError,
                          tc("close"),
                          opts.onDismissModalError,
                          null,
                        )
                      : nothing,
                    role: "alert",
                    politeness: "assertive",
                    extraClass: "ig-dialog-error",
                  })}
                </div>
                <div class="mv-dialog-actions mv-dialog-footer">
                  <button
                    type="button"
                    class="mv-btn-secondary ig-dialog-cancel"
                    ?autofocus=${true}
                    ?disabled=${actionBusy}
                    @click=${opts.onCloseModal}
                  >
                    ${tc("cancel")}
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

/** Render the transient integration-reload holdover banner after pairing, unbind, or reboot. */
export function renderReloadBanner(
  holdingOver: boolean,
  t: IntegrationSettingsT,
  workspace = false,
): TemplateResult | typeof nothing {
  if (!holdingOver) return nothing;
  return html`
    <div class="ig-reload-banner ${workspace ? "is-workspace" : ""}" role="status" aria-live="polite">
      ${renderAlertRow({
        severity: "info",
        icon: "mdi:refresh",
        title: t("reloading_banner"),
      })}
    </div>
  `;
}

/** Render the optional open-source project support footer links. */
export function renderSupportFooter(
  showSupportLinks: boolean,
  t: IntegrationSettingsT,
  tc: CommonT,
  workspace = false,
): TemplateResult | typeof nothing {
  if (!showSupportLinks) return nothing;
  const newTabLabel = tc("opens_in_new_tab");
  return html`
    <div class="ig-support-footer ${workspace ? "is-workspace" : ""}">
      <span class="ig-support-prefix">${t("support_prefix")}</span>
      <span class="ig-support-links">
        ${renderExternalLink({
          href: _SUPPORT_SPONSORS_URL,
          label: t("support_sponsors"),
          newTabLabel,
        })}
        <span class="ig-support-sep" aria-hidden="true">·</span>
        ${renderExternalLink({
          href: _SUPPORT_KOFI_URL,
          label: t("support_kofi"),
          newTabLabel,
        })}
      </span>
    </div>
  `;
}
