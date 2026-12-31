/**
 * Pure unit status list, read-group table, write history, and onboarding
 * templates for `custom:meltem-system-health-card`.
 */

import { html, nothing, type TemplateResult } from "lit";

import type { SystemHealthCardI18nKey } from "../../generated/i18n/system_health.ts";
import type {
  SystemHealthGatewayPayload,
  SystemHealthPayload,
  SystemHealthReadGroupPayload,
  SystemHealthUnitPayload,
} from "../../generated/ws_types.ts";
import {
  cleanEntityId,
  formatInteger,
  isFiniteNumber,
  ownGet,
  safeDomId,
} from "../../shared/format.ts";
import { chipToneClass, renderEmptyState, renderEntityChip } from "../chrome.ts";
import { canNavigateRoom, dispatchMoreInfo } from "../shared.ts";
import {
  badgeChipTone,
  cleanText,
  connPresentation,
  type GatewayConfirmModalState,
  isNonNegativeFinite,
  isPositiveFinite,
  type LabelSpec,
  renderErrorCallout,
  renderNavLink,
  renderResolvedErrorCallout,
  type SystemHealthTextHelper,
  safeInternalUrl,
} from "./system-health-gateway.ts";
import {
  type BadgeTone,
  classifyReadGroup,
  formatAgeSeconds,
  formatRelativeAge,
  formatWriteKeyLabel,
  isPairingActive,
  isPairingResumable,
  pairingFailureKey,
  pairingStatusLabelKey,
  partitionReadGroups,
  type ReadGroupStateKind,
  readGroupLabel,
  shouldShowReadGroupError,
  shouldSuppressUnitErrorCallout,
  sortUnitsByUrgency,
  type UnitHealthKind,
  unitHasFault,
  unitHealthStatus,
  unitWriteIssueTone,
  writeStatusBadge,
} from "./system-health-logic.ts";

export const COLLAPSED_READ_GROUP_LIMIT = 4;

const _UNIT_HEALTH_SPEC: Readonly<
  Record<UnitHealthKind, LabelSpec & { readonly tone: BadgeTone }>
> = {
  offline: { tone: "error", cardKey: "unit_status_offline" },
  fault: { tone: "error", cardKey: "unit_fault_badge" },
  stale: { tone: "warn", cardKey: "status_stale" },
  initializing: { tone: "muted", cardKey: "unit_initializing" },
  ok: { tone: "ok", cardKey: "unit_status_ok" },
  unknown: { tone: "muted", commonKey: "waiting" },
};

const _READ_GROUP_STATE_SPEC: Readonly<Record<ReadGroupStateKind, LabelSpec>> = {
  stale: { cardKey: "status_stale" },
  retrying: { cardKey: "group_retrying" },
  unsupported: { cardKey: "group_unsupported" },
  fresh: { cardKey: "group_fresh" },
  waiting: { commonKey: "waiting" },
};

const _UNIT_FAULT_SPECS: ReadonlyArray<{
  readonly flag: "error_status" | "device_fault" | "value_error_status" | "rf_comm_status";
  readonly icon: string;
  readonly labelKey: SystemHealthCardI18nKey;
}> = [
  { flag: "error_status", icon: "mdi:alert-circle-outline", labelKey: "fault_error_status" },
  { flag: "device_fault", icon: "mdi:alert-octagon-outline", labelKey: "device_fault" },
  { flag: "value_error_status", icon: "mdi:alert-outline", labelKey: "value_error" },
  { flag: "rf_comm_status", icon: "mdi:radio-tower", labelKey: "fault_rf_comm" },
];

export function countStaleReadGroups(groups: readonly SystemHealthReadGroupPayload[]): number {
  let count = 0;
  for (const grp of groups) {
    if (classifyReadGroup(grp).state === "stale") count += 1;
  }
  return count;
}

export interface UnitsSectionOptions {
  readonly host: HTMLElement;
  readonly data: SystemHealthPayload;
  readonly units: readonly SystemHealthUnitPayload[];
  readonly holdingOver: boolean;
  readonly roomNavigationEnabled: boolean | undefined;
  readonly serverNowMs: number;
  readonly expandedUnits: ReadonlySet<string>;
  readonly expandedReadGroups: ReadonlySet<string>;
  readonly expandedErrorDetails: ReadonlySet<string>;
  readonly gatewayActionBusy: boolean;
  readonly text: SystemHealthTextHelper;
  readonly onToggleUnit: (key: string) => void;
  readonly onToggleReadGroups: (key: string) => void;
  readonly onToggleErrorDetail: (id: string) => void;
  readonly onOpenUnbindModal: (modal: GatewayConfirmModalState) => void;
}

function _renderUnitTelemetryChips(
  opts: UnitsSectionOptions,
  unit: SystemHealthUnitPayload,
  health: UnitHealthKind,
  gatewayOffline: boolean,
): TemplateResult | typeof nothing {
  const { host, serverNowMs: nowMs, text } = opts;
  const { lang } = text;
  const chips: TemplateResult[] = [];
  for (const spec of _UNIT_FAULT_SPECS) {
    if (unit[spec.flag] === true) {
      const label = text.t(spec.labelKey);
      chips.push(
        renderEntityChip(host, {
          icon: spec.icon,
          label,
          entityId: ownGet(unit.entities, spec.flag),
          ariaLabel: text.scopedUnitLabel(label, unit.name),
          tone: "error",
        }),
      );
    }
  }
  const connEntity = cleanEntityId(unit.entities.connectivity);
  if (connEntity && !(gatewayOffline && health === "offline")) {
    const conn = connPresentation(unit.connectivity);
    const label = text.t(conn.textKey);
    chips.push(
      renderEntityChip(host, {
        icon: conn.icon,
        label,
        entityId: connEntity,
        ariaLabel: text.scopedUnitLabel(label, unit.name),
        tone: unit.connectivity === false ? "error" : undefined,
      }),
    );
  }
  const dataHealthEntity = cleanEntityId(unit.entities.data_health);
  if (
    !(health === "offline" && unit.data_health_stale === true) &&
    (unit.data_health_stale !== null || dataHealthEntity)
  ) {
    const dhKey: SystemHealthCardI18nKey =
      unit.data_health_stale === true
        ? "unit_chip_data_stale"
        : unit.data_health_stale === false
          ? "unit_chip_data_fresh"
          : "unit_chip_data_health";
    const label = text.t(dhKey);
    chips.push(
      renderEntityChip(host, {
        icon: "mdi:heart-pulse",
        label,
        entityId: dataHealthEntity ?? undefined,
        ariaLabel: text.scopedUnitLabel(label, unit.name),
        tone: unit.data_health_stale === true ? "warn" : undefined,
      }),
    );
  }
  const lastUpdateEntity = cleanEntityId(unit.entities.last_successful_update);
  const lastUpdateAge = formatRelativeAge(unit.last_successful_update, nowMs, lang);
  if (lastUpdateAge !== "—" || lastUpdateEntity) {
    const label = text.t("unit_chip_updated", { age: lastUpdateAge });
    chips.push(
      renderEntityChip(host, {
        icon: "mdi:clock-check-outline",
        label,
        entityId: lastUpdateEntity,
        ariaLabel: text.scopedUnitLabel(label, unit.name),
      }),
    );
  }
  return chips.length > 0 ? html`<div class="sh-chip-row">${chips}</div>` : nothing;
}

function _renderReadGroupRow(
  grp: SystemHealthReadGroupPayload,
  unit: SystemHealthUnitPayload,
  gw: SystemHealthGatewayPayload | null | undefined,
  text: SystemHealthTextHelper,
  nowMs: number,
): TemplateResult {
  const { lang } = text;
  const cls = classifyReadGroup(grp);
  const stateText = text.resolveLabel(_READ_GROUP_STATE_SPEC[cls.state]);
  const hasFailures = isPositiveFinite(grp.consecutive_failures);
  const groupError = shouldShowReadGroupError(grp, unit, gw) ? cleanText(grp.last_error) : null;
  const metaParts: string[] = [];
  if (hasFailures) {
    metaParts.push(
      text.t("group_failures", { count: formatInteger(grp.consecutive_failures, lang) }),
    );
  }
  if (groupError) {
    metaParts.push(groupError);
  }
  return html`
    <div class="sh-group-row ${cls.isWarnRow ? "is-warn" : ""}" role="listitem">
      <div class="sh-group-top">
        <span class="sh-group-name">${readGroupLabel(grp.group, lang)}</span>
        <span class="sh-group-age">
          ${formatRelativeAge(grp.last_successful_read, nowMs, lang)}
        </span>
        <span class="mv-chip is-compact${chipToneClass(badgeChipTone(cls.tone))}">
          ${stateText}
        </span>
      </div>
      ${
        metaParts.length > 0
          ? html`<div class="sh-group-meta">${metaParts.join(" · ")}</div>`
          : nothing
      }
    </div>
  `;
}

function _renderReadGroupsBlock(
  opts: UnitsSectionOptions,
  unit: SystemHealthUnitPayload,
  gw: SystemHealthGatewayPayload | null | undefined,
): TemplateResult | typeof nothing {
  if (unit.read_groups.length === 0) return nothing;
  const { serverNowMs: nowMs, text } = opts;
  const { lang } = text;
  const { issueGroups, waitingGroups, healthyGroups } = partitionReadGroups(unit.read_groups);
  const total = unit.read_groups.length;
  const gwOffline = gw?.connected === false;
  const unitStatus = unitHealthStatus(unit, gwOffline);
  const unitOffline = unitStatus === "offline";
  const unitInitializing = unitStatus === "initializing";
  const staleCount = countStaleReadGroups(issueGroups);
  const allStale = total > 0 && staleCount === total;
  const collapseAll = gwOffline || unitOffline || unitInitializing || allStale;
  const isExpanded = opts.expandedReadGroups.has(unit.key);
  const gridId = `sh-unit-groups-${safeDomId(unit.key)}`;

  let visibleGroups: readonly SystemHealthReadGroupPayload[];
  let summaryText: string;
  let summaryTone: BadgeTone;
  let showToggle: boolean;
  let toggleExpanded: boolean;
  let toggleLabel: string;

  if (collapseAll) {
    toggleExpanded = isExpanded;
    visibleGroups = isExpanded ? [...issueGroups, ...waitingGroups, ...healthyGroups] : [];
    if (gwOffline) {
      if (allStale) {
        summaryText = text.t(
          total === 1 ? "read_groups_all_stale_gateway_one" : "read_groups_all_stale_gateway",
          {
            total: formatInteger(total, lang),
          },
        );
      } else {
        summaryText =
          staleCount > 0
            ? text.t(
                staleCount === 1
                  ? "read_groups_gateway_offline_stale_one"
                  : "read_groups_gateway_offline_stale",
                { stale: formatInteger(staleCount, lang) },
              )
            : text.t("read_groups_gateway_offline_fresh", {
                fresh: formatInteger(healthyGroups.length, lang),
                total: formatInteger(total, lang),
              });
      }
      summaryTone = "muted";
    } else if (unitInitializing) {
      const waitingCount = total - healthyGroups.length;
      summaryText =
        waitingCount > 0
          ? text.t(
              waitingCount === 1 ? "read_groups_initializing_one" : "read_groups_initializing",
              { waiting: formatInteger(waitingCount, lang) },
            )
          : text.t("read_groups_summary_ok", {
              fresh: formatInteger(healthyGroups.length, lang),
              total: formatInteger(total, lang),
            });
      summaryTone = "muted";
    } else if (allStale) {
      summaryText = text.t(total === 1 ? "read_groups_all_stale_one" : "read_groups_all_stale", {
        total: formatInteger(total, lang),
      });
      summaryTone = "warn";
    } else {
      summaryText =
        staleCount > 0
          ? text.t(
              staleCount === 1
                ? "read_groups_unit_offline_stale_one"
                : "read_groups_unit_offline_stale",
              { stale: formatInteger(staleCount, lang) },
            )
          : text.t("read_groups_unit_offline_fresh", {
              fresh: formatInteger(healthyGroups.length, lang),
              total: formatInteger(total, lang),
            });
      summaryTone = "warn";
    }
    showToggle = true;
    toggleLabel = isExpanded
      ? text.t("read_groups_hide_details")
      : text.t("read_groups_show_details", { count: formatInteger(total, lang) });
  } else {
    toggleExpanded = total <= COLLAPSED_READ_GROUP_LIMIT || isExpanded;
    visibleGroups = toggleExpanded
      ? [...issueGroups, ...waitingGroups, ...healthyGroups]
      : [...issueGroups, ...waitingGroups];
    summaryText =
      issueGroups.length > 0
        ? text.t(
            issueGroups.length === 1
              ? "read_groups_summary_issues_one"
              : "read_groups_summary_issues",
            {
              issues: formatInteger(issueGroups.length, lang),
              fresh: formatInteger(healthyGroups.length, lang),
              total: formatInteger(total, lang),
            },
          )
        : text.t("read_groups_summary_ok", {
            fresh: formatInteger(healthyGroups.length, lang),
            total: formatInteger(total, lang),
          });
    summaryTone = issueGroups.length > 0 ? "warn" : healthyGroups.length === total ? "ok" : "muted";
    showToggle = total > COLLAPSED_READ_GROUP_LIMIT && healthyGroups.length > 0;
    toggleLabel = toggleExpanded
      ? text.t("read_groups_hide_healthy")
      : text.t("read_groups_show_all", { count: formatInteger(total, lang) });
  }

  return html`
    <div class="sh-groups-block">
      <div class="sh-groups-head">
        <span class="sh-subhead">${text.t("read_groups_label")}</span>
        <span class="sh-groups-head-right">
          <span class="mv-chip is-compact${chipToneClass(badgeChipTone(summaryTone))}">
            ${summaryText}
          </span>
          ${
            showToggle
              ? html`
                  <button
                    type="button"
                    class="mv-chip sh-groups-toggle"
                    aria-expanded=${toggleExpanded ? "true" : "false"}
                    aria-controls=${visibleGroups.length > 0 ? gridId : nothing}
                    aria-label=${text.scopedUnitLabel(toggleLabel, unit.name) ?? nothing}
                    @click=${() => opts.onToggleReadGroups(unit.key)}
                  >
                    <span>${toggleLabel}</span>
                    <ha-icon
                      class="mv-disclosure-chevron ${toggleExpanded ? "is-open" : ""}"
                      icon="mdi:chevron-down"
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
              <div id=${gridId} class="sh-group-grid" role="list">
                ${visibleGroups.map((grp) => _renderReadGroupRow(grp, unit, gw, text, nowMs))}
              </div>
            `
          : nothing
      }
    </div>
  `;
}

function _renderUnitDetails(
  opts: UnitsSectionOptions,
  unit: SystemHealthUnitPayload,
  panelId: string,
): TemplateResult {
  const { host, data, holdingOver, roomNavigationEnabled, gatewayActionBusy, text } = opts;
  const { lang } = text;
  const gatewayOffline = data.gateway?.connected === false;
  const health = unitHealthStatus(unit, gatewayOffline);
  const canNav = canNavigateRoom(unit.navigation_path, roomNavigationEnabled);
  const deviceUrl = safeInternalUrl(unit.device_url);
  const suppressCallout = shouldSuppressUnitErrorCallout(unit, data.gateway);
  const fallbackEntity =
    cleanEntityId(unit.entities.connectivity) ??
    cleanEntityId(unit.entities.data_health) ??
    cleanEntityId(unit.entities.error_status);
  const canUnbind = data.can_manage_gateway === true;
  const unbindDisabled =
    holdingOver ||
    gatewayActionBusy ||
    gatewayOffline ||
    data.self_test?.status === "running" ||
    isPairingActive(data.pairing);
  const hasActions = canNav || Boolean(fallbackEntity) || Boolean(deviceUrl) || canUnbind;
  const openRoomLabel = text.t("open_room");
  const openDetailsLabel = text.common("open_details");
  const openDeviceLabel = text.t("open_device");
  const unbindLabel = text.t("unit_unbind_btn");

  return html`
    <div id=${panelId} class="sh-unit-details">
      ${
        suppressCallout
          ? renderErrorCallout({
              id: `unit:${unit.key}`,
              primaryMessage: null,
              technicalDetail: null,
              pos: "start",
              expandedErrorDetails: opts.expandedErrorDetails,
              text,
              onToggleErrorDetail: opts.onToggleErrorDetail,
            })
          : renderResolvedErrorCallout({
              id: `unit:${unit.key}`,
              kind: unit.last_room_error_kind,
              rawError: unit.last_room_error,
              scope: "unit",
              fallbackKey: "last_room_error",
              pos: "start",
              scopeLabel: unit.name,
              expandedErrorDetails: opts.expandedErrorDetails,
              text,
              onToggleErrorDetail: opts.onToggleErrorDetail,
            })
      }

      ${_renderUnitTelemetryChips(opts, unit, health, gatewayOffline)}
      ${_renderReadGroupsBlock(opts, unit, data.gateway)}

      ${
        unit.recent_writes.length > 0
          ? html`
              <div>
                <div class="sh-subhead">${text.t("writes_label")}</div>
                <div class="sh-writes-list" role="list">
                  ${unit.recent_writes.map((wr) => {
                    const badge = writeStatusBadge(wr.status, lang);
                    const writeError = cleanText(wr.last_error);
                    return html`
                      <div class="sh-write-row" role="listitem">
                        <span>${formatWriteKeyLabel(wr.write_key, lang)}</span>
                        <span class="mv-chip is-compact${chipToneClass(badgeChipTone(badge.tone))}">
                          ${badge.label}
                        </span>
                        ${
                          writeError
                            ? html`<span class="sh-write-err">${writeError}</span>`
                            : nothing
                        }
                      </div>
                    `;
                  })}
                </div>
              </div>
            `
          : nothing
      }

      ${
        hasActions
          ? html`
              <div class="sh-detail-actions">
                ${
                  canNav
                    ? renderNavLink(
                        host,
                        unit.navigation_path.trim(),
                        "mdi:arrow-right",
                        openRoomLabel,
                        {
                          resolveRelative: true,
                          ariaLabel: text.scopedUnitLabel(openRoomLabel, unit.name),
                        },
                      )
                    : fallbackEntity
                      ? html`
                          <button
                            type="button"
                            class="mv-btn-secondary"
                            aria-label=${text.scopedUnitLabel(openDetailsLabel, unit.name) ?? nothing}
                            @click=${() => dispatchMoreInfo(host, fallbackEntity)}
                          >
                            <ha-icon icon="mdi:information-outline" aria-hidden="true"></ha-icon>
                            <span>${openDetailsLabel}</span>
                          </button>
                        `
                      : nothing
                }
                ${
                  deviceUrl
                    ? renderNavLink(host, deviceUrl, "mdi:cog-outline", openDeviceLabel, {
                        ariaLabel: text.scopedUnitLabel(openDeviceLabel, unit.name),
                      })
                    : nothing
                }
                ${
                  canUnbind
                    ? html`
                        <button
                          type="button"
                          class="mv-btn-secondary is-danger"
                          data-action="unbind"
                          ?disabled=${unbindDisabled}
                          aria-label=${text.scopedUnitLabel(unbindLabel, unit.name) ?? nothing}
                          @click=${() => opts.onOpenUnbindModal({ kind: "unbind", unit })}
                        >
                          <ha-icon icon="mdi:link-variant-off" aria-hidden="true"></ha-icon>
                          <span>${unbindLabel}</span>
                        </button>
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

function _renderUnitRow(opts: UnitsSectionOptions, unit: SystemHealthUnitPayload): TemplateResult {
  const { data, expandedUnits, text } = opts;
  const { lang } = text;
  const gatewayOffline = data.gateway?.connected === false;
  const health = unitHealthStatus(unit, gatewayOffline);
  const healthSpec = _UNIT_HEALTH_SPEC[health];
  const writeIssueTone = unitWriteIssueTone(unit);
  const hasWriteIssue = writeIssueTone !== null;
  const hasFaultFlag = unitHasFault(unit);
  const calmGatewayCascade =
    gatewayOffline && health === "offline" && !hasFaultFlag && !hasWriteIssue;
  const dotTone = calmGatewayCascade
    ? "muted"
    : health === "ok" && hasWriteIssue
      ? writeIssueTone === "error"
        ? "fault"
        : "stale"
      : health;
  const statusChipTone: BadgeTone = calmGatewayCascade ? "muted" : healthSpec.tone;
  const expanded = expandedUnits.has(unit.key);
  const panelId = `sh-unit-panel-${safeDomId(unit.key)}`;
  const profileLabel = cleanText(unit.profile_label);
  const slaveLabel = isNonNegativeFinite(unit.slave)
    ? text.t("unit_address", { slave: formatInteger(unit.slave, lang) })
    : "";
  const addressLine = [slaveLabel, profileLabel].filter(Boolean).join(" · ");
  const rfParts: string[] = [];
  if (isFiniteNumber(unit.rf_signal_strength)) {
    rfParts.push(text.t("unit_rf_rssi", { rssi: formatInteger(unit.rf_signal_strength, lang) }));
  }
  if (isNonNegativeFinite(unit.rf_last_seen_age_seconds)) {
    rfParts.push(
      text.t("unit_rf_age", { age: formatAgeSeconds(unit.rf_last_seen_age_seconds, lang) }),
    );
  }

  return html`
    <div class="sh-unit-item" role="listitem">
      <button
        type="button"
        class="sh-unit-summary"
        aria-expanded=${expanded ? "true" : "false"}
        aria-controls=${expanded ? panelId : nothing}
        @click=${() => opts.onToggleUnit(unit.key)}
      >
        <span class="sh-unit-left">
          <span class="sh-dot ${dotTone}" aria-hidden="true"></span>
          <span class="sh-unit-text">
            <span class="sh-unit-name-line">
              <span class="sh-unit-name">${unit.name}</span>
              ${addressLine ? html`<span class="sh-unit-slave">${addressLine}</span>` : nothing}
            </span>
            ${
              rfParts.length > 0
                ? html`<span class="sh-unit-sub">${rfParts.join(" · ")}</span>`
                : nothing
            }
          </span>
        </span>

        <span class="sh-unit-right">
          ${
            health === "ok" && hasWriteIssue
              ? html`<span class="mv-chip is-compact${chipToneClass(writeIssueTone)}">${text.t("write_issue_badge")}</span>`
              : html`
                  ${
                    health !== "fault" && hasFaultFlag
                      ? html`<span class="mv-chip is-compact is-error">${text.t("unit_fault_badge")}</span>`
                      : nothing
                  }
                  ${
                    hasWriteIssue
                      ? html`<span class="mv-chip is-compact${chipToneClass(writeIssueTone)}">${text.t("write_issue_badge")}</span>`
                      : nothing
                  }
                  ${
                    (health === "fault" || health === "unknown") && unit.data_health_stale === true
                      ? html`<span class="mv-chip is-compact is-warn">${text.t("status_stale")}</span>`
                      : nothing
                  }
                  <span class="mv-chip is-compact${chipToneClass(badgeChipTone(statusChipTone))}">
                    ${text.resolveLabel(healthSpec)}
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

      ${expanded ? _renderUnitDetails(opts, unit, panelId) : nothing}
    </div>
  `;
}

export function renderUnitsSection(opts: UnitsSectionOptions): TemplateResult {
  const sortedUnits = sortUnitsByUrgency(opts.units, opts.data.gateway?.connected === false);
  return html`
    <section class="sh-section" aria-labelledby="sh-units-heading">
      <div class="sh-section-head">
        <h3 id="sh-units-heading" class="sh-section-title">${opts.text.t("units_heading")}</h3>
      </div>
      <div class="sh-unit-list" role="list">
        ${sortedUnits.map((unit) => _renderUnitRow(opts, unit))}
      </div>
    </section>
  `;
}

export interface EmptyUnitsBlockOptions {
  readonly data: SystemHealthPayload;
  readonly gw: SystemHealthGatewayPayload;
  readonly holdingOver: boolean;
  readonly gatewayActionBusy: boolean;
  readonly acknowledgedPairingFailureKey: string | null;
  readonly text: SystemHealthTextHelper;
  readonly onOpenPairing: () => void;
}

export function renderEmptyUnitsBlock(
  opts: EmptyUnitsBlockOptions,
): TemplateResult | typeof nothing {
  const { data, gw, holdingOver, gatewayActionBusy, acknowledgedPairingFailureKey, text } = opts;
  if (!data.can_manage_gateway) {
    return renderEmptyState(text.common("no_units"), "mdi:air-filter");
  }
  const pairing = data.pairing;
  const resumable = isPairingResumable(pairing);
  const failureKey = pairingFailureKey(pairing);
  const hasUnackedFailure = failureKey !== null && failureKey !== acknowledgedPairingFailureKey;
  const showPairingStatus = (resumable || hasUnackedFailure) && pairing !== null;
  const statusText =
    showPairingStatus && pairing ? text.t(pairingStatusLabelKey(pairing.status)) : null;
  const disabled =
    holdingOver ||
    gatewayActionBusy ||
    gw.connected === false ||
    data.self_test?.status === "running";

  return html`
    <div class="sh-empty-onboarding">
      <div class="sh-empty-onboarding-head">
        <ha-icon icon="mdi:radio-tower" aria-hidden="true"></ha-icon>
        <h3 class="sh-empty-onboarding-title">${text.t("empty_units_onboarding_title")}</h3>
      </div>
      <p class="sh-hint">${text.t("empty_units_onboarding_body")}</p>
      <button
        type="button"
        class="mv-btn-primary"
        data-action="pair-first"
        ?disabled=${disabled}
        @click=${opts.onOpenPairing}
      >
        <ha-icon icon=${showPairingStatus ? "mdi:radio-tower" : "mdi:plus-circle-outline"} aria-hidden="true"></ha-icon>
        <span>
          ${
            showPairingStatus && statusText
              ? text.t("gateway_mgmt_resume_pairing", { status: statusText })
              : text.t("gateway_mgmt_pair_first_btn")
          }
        </span>
      </button>
    </div>
  `;
}
