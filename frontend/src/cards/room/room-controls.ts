/**
 * Stateless header, hero, airflow slider, preset toolbar, and alert templates
 * for `custom:meltem-room-card`.
 */

import { html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import type { AirflowSliderTone } from "../../components/airflow_slider.ts";
import type { AlertItemPayload, RoomOverviewPayload } from "../../generated/ws_types.ts";
import { saveSettingsWorkspaceTarget } from "../../shared/disclosure_state.ts";
import { cleanEntityId, finiteNumber } from "../../shared/format.ts";
import { showToast } from "../../toast.ts";
import {
  chipToneClass,
  type IconBadgeTone,
  iconBadgeToneClass,
  type MenuHeadingOption,
  type MenuItemOption,
  renderAlertRow,
  renderCouplingBracket,
  renderEntityChip,
  renderMenuPanel,
} from "../chrome.ts";
import {
  type CardTone,
  dispatchMoreInfo,
  handleSpaLinkClick,
  isSensorControlledOperationMode as isSensorControlledMode,
  isTerminalWriteIssue,
  resolveRoomHref,
} from "../shared.ts";
import {
  averageMeasuredAirflow,
  type CommonLabels,
  clampAirflow,
  computeUnifiedTriggerInfo,
  coupledSliderValue,
  type EffectiveTargetPair,
  hasUnifiedModeMenu,
  intensivePresetMeta,
  isFrostSplitBlocked,
  isRoomInitializing,
  isTransientWriteStatus,
  type ModeBadgeInfo,
  operationModeOptionIcon,
  operationModeOptionLabel,
  presetAirflowMeta,
  presetOptionIcon,
  presetOptionLabel,
  type RoomCardLayout,
  type RoomFanVisual,
  type RoomHeadline,
  type RoomKpiMode,
  type RoomLabels,
  type RoomWriteBadge,
  resolveActivePreset,
  stripUnitAlertPrefix,
} from "./room-logic.ts";

export interface RoomRenderView {
  data: RoomOverviewPayload;
  effectiveAvailable: boolean;
  room: RoomLabels;
  common: CommonLabels;
  lang: string;
  layout: RoomCardLayout;
  compact: boolean;
  tone: CardTone;
  badgeTone: IconBadgeTone;
  fanVisual: RoomFanVisual;
  modeBadge: ModeBadgeInfo;
  modeMenuOptions: readonly string[];
  splitMode: boolean;
  target: EffectiveTargetPair;
  headline: RoomHeadline;
  writeBadge: RoomWriteBadge | null;
  inlineWriteBadge: RoomWriteBadge | null;
  actualMismatch: string | null;
  supplyDivergence: number | null;
  extractDivergence: number | null;
  measuredSummaryValue: string | null;
  hasDivergence: boolean;
  isAutomatedMode: boolean;
  isFrostLocked: boolean;
  hasDisplayedFrostAlert: boolean;
  isStopped: boolean;
  isRunning: boolean;
  powerAriaLabel: string;
  powerTitle: string;
  splitAriaLabel: string | undefined;
  controlsDisabled: boolean;
  canControlAirflow: boolean;
  canTogglePower: boolean;
  canToggleLink: boolean;
  canRetryWrite: boolean;
  showBalanceApply: boolean;
  isIntensiveActive: boolean;
  timeProgramEntity: string | undefined;
  isTimeProgramActive: boolean;
  isTimeProgramPending: boolean;
  isPending: boolean;
  sliderTone: "balanced" | "intensive";
  showHeader: boolean;
  showProfileBadge: boolean;
  navPath: string | undefined;
  settingsPath: string | undefined;
  canNavigateTitle: boolean;
  moreInfoEntity: string | undefined;
  kpiMode: RoomKpiMode;
  isPreviewing: boolean;
  isAutoModulated: boolean;
  err: string | null;
  writeAnnouncement: string;
}

function _sliderLabel(name: string, suffix: string): string {
  const cleanName = name.trim();
  return cleanName ? `${cleanName} ${suffix}` : suffix;
}

export function renderRoomSplitReadout(
  view: RoomRenderView,
  variant: "hero" | "tile",
): TemplateResult {
  const { headline, splitAriaLabel } = view;
  const wrapClass = variant === "tile" ? "mv-tile-flow is-split" : "mv-split-readout";
  const supplyClass = variant === "tile" ? "mv-tile-split-num" : "mv-supply-val";
  const extractClass = variant === "tile" ? "mv-tile-split-num" : "mv-extract-val";
  const sepClass = variant === "tile" ? "mv-tile-split-sep" : "mv-hero-sep";
  const unitClass = variant === "tile" ? "mv-tile-unit" : "mv-hero-unit";
  return html`
    <span class=${wrapClass}>
      ${splitAriaLabel ? html`<span class="mv-sr-only">${splitAriaLabel}</span>` : nothing}
      <bdi dir="ltr" class="mv-split-nums" aria-hidden="true">
        <span class=${supplyClass}>
          <span>${headline.supplyValue ?? "—"}</span>
          <span class="mv-supply-arrow">↑</span>
        </span>
        <span class=${sepClass}>/</span>
        <span class=${extractClass}>
          <span>${headline.extractValue ?? "—"}</span>
          <span class="mv-extract-arrow">↓</span>
        </span>
      </bdi>
      ${
        headline.secondary
          ? html`<span class=${unitClass} aria-hidden="true">${headline.secondary}</span>`
          : nothing
      }
    </span>
  `;
}

export function renderRoomHeadlineValue(
  view: RoomRenderView,
  opts: {
    readonly variant: "hero" | "tile";
    readonly animPaused: boolean;
    readonly showModeChip?: boolean;
  },
): TemplateResult {
  const { data, common, headline } = view;
  const isTile = opts.variant === "tile";
  const valueClass = isTile ? "mv-tile-flow" : "mv-hero-value";
  const unitClass = isTile ? "mv-tile-unit" : "mv-hero-unit";
  const showUnavailableSr = !isTile || !opts.showModeChip;
  const unavailableLabel =
    data.gateway_connected === false
      ? common.gateway_offline
      : isRoomInitializing(data)
        ? common.initializing
        : common.unavailable;
  const valueNode = html`
    <span
      class="${valueClass} ${
        headline.mode === "unavailable" || headline.mode === "unknown" ? "is-muted" : ""
      } ${
        headline.mode === "pending_balanced"
          ? `mv-pending-pulse${opts.animPaused ? " is-paused" : ""}`
          : ""
      }"
    >
      ${
        headline.mode === "unknown"
          ? html`
              <span aria-hidden="true">${headline.primary}</span>
              <span class="mv-sr-only">${common.unknown}</span>
            `
          : headline.mode === "unavailable"
            ? html`
                <span aria-hidden="true">${headline.primary}</span>
                ${
                  showUnavailableSr
                    ? html`<span class="mv-sr-only">${unavailableLabel}</span>`
                    : nothing
                }
              `
            : headline.mode === "pending_balanced"
              ? html`<bdi dir="ltr">${headline.primary}</bdi>`
              : isTile
                ? html`<span>${headline.primary}</span>`
                : headline.primary
      }
      ${
        isTile && headline.secondary
          ? html`<span
              class=${unitClass}
              aria-hidden=${
                headline.mode === "unavailable" || headline.mode === "unknown" ? "true" : nothing
              }
            >${headline.secondary}</span>`
          : nothing
      }
    </span>
  `;

  if (isTile) {
    return valueNode;
  }

  return html`
    <span class="mv-hero-primary">
      ${valueNode}
      ${
        headline.secondary
          ? html`<span
              class=${unitClass}
              aria-hidden=${
                headline.mode === "unavailable" || headline.mode === "unknown" ? "true" : nothing
              }
            >${headline.secondary}</span>`
          : nothing
      }
    </span>
  `;
}

export function renderRoomPowerButton(
  view: RoomRenderView,
  opts: {
    readonly busy: boolean;
    readonly extraClass?: string;
    readonly onTogglePower: (data: RoomOverviewPayload) => void;
  },
): TemplateResult {
  const cls =
    `mv-icon-btn mv-power-btn ${opts.extraClass ?? ""} ${view.isRunning ? "is-on" : ""}`.trim();
  return html`
    <button
      type="button"
      class=${cls}
      aria-label=${view.powerAriaLabel}
      title=${view.powerTitle}
      aria-busy=${opts.busy ? "true" : nothing}
      ?disabled=${view.controlsDisabled || !view.canTogglePower}
      @click=${() => opts.onTogglePower(view.data)}
    >
      <ha-icon icon="mdi:power" aria-hidden="true"></ha-icon>
    </button>
  `;
}

export function renderRoomInlineWriteChip(
  view: RoomRenderView,
  variant: "hero" | "tile",
  animPaused: boolean,
): TemplateResult | typeof nothing {
  const badge = view.inlineWriteBadge;
  if (!badge) return nothing;
  const baseCls =
    variant === "tile"
      ? "mv-chip is-compact mv-tile-mode-chip is-write"
      : "mv-chip is-compact mv-hero-write-chip";
  const labelCls = variant === "tile" ? "mv-tile-mode-label" : "mv-hero-write-label";
  const statusAnimCls =
    badge.status === "pending"
      ? ` mv-pending-pulse${animPaused ? " is-paused" : ""}`
      : badge.status === "confirmed"
        ? " mv-confirm-enter"
        : "";
  return html`
    <span class="${baseCls}${chipToneClass(badge.tone)}${statusAnimCls}">
      <ha-icon icon=${badge.icon} aria-hidden="true"></ha-icon>
      <span class=${labelCls}>${badge.label}</span>
    </span>
  `;
}

export function renderRoomMeasuredNote(view: RoomRenderView): TemplateResult | typeof nothing {
  if (!view.hasDivergence || !view.measuredSummaryValue) return nothing;
  const { room, common } = view;
  const valueText = `${view.measuredSummaryValue}\u00a0${common.m3h_unit}`;
  const summaryText = room.measured_actual_summary.replaceAll("{value}", valueText);
  const hasSlash = view.measuredSummaryValue.includes("/");
  const summaryParts = hasSlash ? room.measured_actual_summary.split("{value}") : null;
  return html`
    <div class="mv-measured-note">
      <span>
        ${
          summaryParts && summaryParts.length === 2
            ? html`${summaryParts[0]}<bdi dir="ltr">${valueText}</bdi>${summaryParts[1]}`
            : summaryText
        }
      </span>
      <mv-tooltip
        .text=${room.measured_divergence_hint}
        .label=${room.measured_differs_note}
      ></mv-tooltip>
    </div>
  `;
}

export function renderRoomCoupledSlider(
  view: RoomRenderView,
  opts: {
    readonly className: string;
    readonly previewSupply: number | null;
    readonly animPaused: boolean;
    readonly onPreview: (value: number) => void;
    readonly onCancel: () => void;
    readonly onCommit: (value: number) => void;
  },
): TemplateResult {
  const { data, room, common } = view;
  const sliderDisabled = view.controlsDisabled || !view.canControlAirflow;
  const measuredText =
    view.hasDivergence && view.measuredSummaryValue
      ? `${room.measured_actual.replaceAll("{value}", view.measuredSummaryValue)} ${common.m3h_unit}`
      : "";
  return html`
    <mv-airflow-slider
      class=${opts.className}
      .value=${live(view.effectiveAvailable ? (opts.previewSupply ?? coupledSliderValue(view.target)) : 0)}
      .measured=${view.effectiveAvailable ? averageMeasuredAirflow(data) : null}
      .measuredText=${measuredText}
      .max=${data.max_airflow}
      .tone=${view.sliderTone}
      .disabled=${sliderDisabled}
      .pending=${view.isPending}
      .paused=${opts.animPaused}
      .autoModulated=${view.isAutoModulated}
      .overrideHint=${view.isAutomatedMode ? room.manual_override_preview : ""}
      .showTicks=${false}
      .label=${_sliderLabel(data.name, common.airflow)}
      .unitLabel=${common.m3h_unit}
      @airflow-preview=${(ev: CustomEvent<{ value: number }>) => {
        const next = finiteNumber(ev.detail?.value);
        if (sliderDisabled || next === null) return;
        opts.onPreview(next);
      }}
      @airflow-cancel=${opts.onCancel}
      @airflow-commit=${(ev: CustomEvent<{ value: number }>) => {
        const next = finiteNumber(ev.detail?.value);
        if (sliderDisabled || next === null) {
          ev.preventDefault();
          opts.onCancel();
          return;
        }
        opts.onCommit(next);
      }}
    ></mv-airflow-slider>
  `;
}

export function renderRoomHeader(
  view: RoomRenderView,
  opts: {
    readonly host: HTMLElement;
    readonly busy: boolean;
    readonly onTogglePower: (data: RoomOverviewPayload) => void;
  },
): TemplateResult {
  const {
    data,
    effectiveAvailable,
    common,
    badgeTone,
    fanVisual,
    modeBadge,
    showProfileBadge,
    navPath,
    settingsPath,
    canNavigateTitle,
    moreInfoEntity,
    room,
  } = view;
  const { host } = opts;

  let titleControl: TemplateResult;
  if (canNavigateTitle && navPath) {
    titleControl = html`
      <a
        class="mv-room-title-link"
        href=${resolveRoomHref(navPath, host)}
        title=${common.open_room.replaceAll("{unit}", data.name)}
        @click=${(ev: MouseEvent) => handleSpaLinkClick(ev, navPath)}
      >
        <span class="mv-room-name">${data.name}</span>
        <ha-icon
          class="mv-room-title-chevron"
          icon="mdi:chevron-right"
          aria-hidden="true"
        ></ha-icon>
      </a>
    `;
  } else if (moreInfoEntity) {
    titleControl = html`
      <button
        type="button"
        class="mv-room-title-btn"
        title=${common.open_details}
        @click=${() => dispatchMoreInfo(host, moreInfoEntity)}
      >
        <span class="mv-room-name">${data.name}</span>
      </button>
    `;
  } else {
    titleControl = html`<span class="mv-room-name">${data.name}</span>`;
  }

  return html`
    <div class="mv-card-header">
      <div class="mv-room-header-main">
        <span
          class="mv-icon-badge mv-room-icon-badge${iconBadgeToneClass(badgeTone)}"
          aria-hidden="true"
        >
          <ha-icon class="mv-fan-rotor" icon=${fanVisual.icon} aria-hidden="true"></ha-icon>
        </span>
        <div class="mv-room-title-block">
          <h2 class="mv-card-title mv-room-heading">${titleControl}</h2>
          ${
            showProfileBadge
              ? html`<span class="mv-room-profile">${data.profile_label}</span>`
              : nothing
          }
        </div>
      </div>
      <div class="mv-room-header-end">
        ${
          !effectiveAvailable
            ? renderEntityChip(host, {
                icon: modeBadge.icon,
                label: modeBadge.label,
                tone: modeBadge.tone,
                muted: isRoomInitializing(data),
                extraClass: "mv-room-status-chip",
              })
            : nothing
        }
        ${
          settingsPath && !canNavigateTitle
            ? html`
                <a
                  class="mv-icon-btn mv-room-settings-btn"
                  href=${resolveRoomHref(settingsPath, host)}
                  aria-label=${room.open_room_settings.replaceAll("{unit}", data.name)}
                  title=${room.open_room_settings.replaceAll("{unit}", data.name)}
                  @click=${(ev: MouseEvent) => {
                    saveSettingsWorkspaceTarget(data.unit_key, "keypad", host);
                    handleSpaLinkClick(ev, settingsPath);
                  }}
                >
                  <ha-icon icon="mdi:cog-outline" aria-hidden="true"></ha-icon>
                </a>
              `
            : nothing
        }
        ${renderRoomPowerButton(view, {
          busy: opts.busy,
          onTogglePower: opts.onTogglePower,
        })}
      </div>
    </div>
  `;
}

export function renderRoomHero(
  view: RoomRenderView,
  opts: {
    readonly host: HTMLElement;
    readonly busy: boolean;
    readonly animPaused: boolean;
    readonly onTogglePower: (data: RoomOverviewPayload) => void;
    readonly onBalanceApply: (data: RoomOverviewPayload, target: number) => void;
  },
): TemplateResult {
  const {
    data,
    room,
    common,
    target,
    headline,
    inlineWriteBadge,
    isPreviewing,
    showBalanceApply,
    isIntensiveActive,
    compact,
    showHeader,
    splitMode,
    effectiveAvailable,
    isStopped,
  } = view;
  const coupledTarget = coupledSliderValue(target);
  const isSplitBalanced = headline.mode === "split" && headline.balanceDelta === common.balanced;
  const showBalanceDelta =
    !inlineWriteBadge &&
    !showBalanceApply &&
    headline.mode === "split" &&
    Boolean(headline.balanceDelta) &&
    !isSplitBalanced;
  const balanceEntity = cleanEntityId(data.entities.airflow_balance);
  const balanceFullLabel =
    headline.balanceDelta && !isSplitBalanced
      ? common.balance_delta.replaceAll("{delta}", headline.balanceDelta)
      : "";
  const writeChip = renderRoomInlineWriteChip(view, "hero", opts.animPaused);
  const hasLeftChip =
    Boolean(inlineWriteBadge) ||
    showBalanceApply ||
    (showBalanceDelta && Boolean(headline.balanceDelta));
  const quietHeroLabel = isIntensiveActive
    ? `${common.airflow} · ${common.intensive}`
    : effectiveAvailable &&
        !isStopped &&
        ((!splitMode && (headline.mode === "balanced" || headline.mode === "pending_balanced")) ||
          isSplitBalanced)
      ? `${common.airflow} · ${common.balanced}`
      : common.airflow;

  return html`
    <div class="mv-hero-row">
      <div class="mv-hero-status-slot ${headline.mode === "split" ? "is-split" : ""}">
        ${writeChip}
        ${
          !inlineWriteBadge && showBalanceApply
            ? renderEntityChip(opts.host, {
                icon: "mdi:scale-balance",
                label: html`
                  <span>${room.balance_apply.replaceAll("{value}", String(coupledTarget))}</span>
                  <span class="mv-sr-only">
                    ${common.m3h_unit} —
                    ${room.balance_apply_aria.replaceAll("{value}", String(coupledTarget))}
                  </span>
                `,
                tone: "info",
                compact: true,
                extraClass: "mv-balance-apply-btn",
                onClick: () => opts.onBalanceApply(data, coupledTarget),
              })
            : nothing
        }
        ${
          showBalanceDelta && headline.balanceDelta
            ? renderEntityChip(opts.host, {
                icon: "mdi:scale-balance",
                label:
                  compact && !balanceEntity
                    ? html`
                        <span aria-hidden="true">${headline.balanceDelta}</span>
                        <span class="mv-sr-only">${balanceFullLabel}</span>
                      `
                    : compact
                      ? headline.balanceDelta
                      : balanceFullLabel,
                compact: true,
                extraClass: isPreviewing ? "mv-balance-chip is-dragging" : "mv-balance-chip",
                entityId: balanceEntity,
                ariaLabel: balanceEntity ? balanceFullLabel : undefined,
              })
            : !hasLeftChip
              ? html`<span class="mv-hero-label">${quietHeroLabel}</span>`
              : nothing
        }
      </div>

      <div class="mv-hero-readout ${headline.mode === "split" ? "is-split" : ""}">
        ${
          headline.mode === "split"
            ? renderRoomSplitReadout(view, "hero")
            : renderRoomHeadlineValue(view, { variant: "hero", animPaused: opts.animPaused })
        }
      </div>

      ${
        !showHeader
          ? html`
              <div class="mv-hero-end">
                ${renderRoomPowerButton(view, {
                  busy: opts.busy,
                  onTogglePower: opts.onTogglePower,
                })}
              </div>
            `
          : nothing
      }
    </div>
  `;
}

export function renderRoomStatusStrip(
  view: RoomRenderView,
  opts: {
    readonly host: HTMLElement;
    readonly onRetryWrite: (data: RoomOverviewPayload) => void;
  },
): TemplateResult | typeof nothing {
  const { data, room, writeBadge, isFrostLocked, canRetryWrite, controlsDisabled } = view;
  const persistentWriteBadge =
    writeBadge && !isTransientWriteStatus(writeBadge.status) ? writeBadge : null;
  const isTerminalIssue =
    persistentWriteBadge !== null && isTerminalWriteIssue(persistentWriteBadge.status);
  const showFrostNotice = isFrostLocked && !view.hasDisplayedFrostAlert;

  if (!persistentWriteBadge && !showFrostNotice) return nothing;

  return html`
    <div class="mv-status-strip">
      ${
        persistentWriteBadge
          ? isTerminalIssue
            ? renderAlertRow({
                severity: persistentWriteBadge.status === "failed" ? "error" : "warning",
                icon: persistentWriteBadge.icon,
                title: persistentWriteBadge.label,
                detail: persistentWriteBadge.detail,
                extraClass: "mv-write-issue-row",
                action: canRetryWrite
                  ? html`
                      <button
                        type="button"
                        class="mv-retry-btn mv-write-retry-btn"
                        ?disabled=${controlsDisabled}
                        @click=${() => opts.onRetryWrite(data)}
                      >
                        <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                        <span>${room.retry_write}</span>
                      </button>
                    `
                  : nothing,
              })
            : renderAlertRow({
                severity: "info",
                icon: persistentWriteBadge.icon,
                title: persistentWriteBadge.label,
                detail: persistentWriteBadge.detail,
                extraClass: "mv-write-issue-row",
              })
          : nothing
      }
      ${
        showFrostNotice
          ? renderEntityChip(opts.host, {
              icon: "mdi:snowflake-alert",
              label: room.frost_split_blocked,
              tone: "info",
              extraClass: "mv-frost-lock-chip",
            })
          : nothing
      }
    </div>
  `;
}

function _renderSplitSliderRow(
  view: RoomRenderView,
  opts: {
    readonly side: "supply" | "extract";
    readonly tone: AirflowSliderTone;
    readonly icon: string;
    readonly label: string;
    readonly preview: number | null;
    readonly target: number | null;
    readonly measured: number | null;
    readonly measuredDivergence: number | null;
    readonly sliderDisabled: boolean;
    readonly animPaused: boolean;
    readonly overrideHint: string;
    readonly onPreview: (value: number) => void;
    readonly onCancel: () => void;
    readonly onCommit: (value: number, ev: CustomEvent<{ value: number }>) => void;
  },
): TemplateResult {
  const { data, room, common } = view;
  const disabled = opts.sliderDisabled;
  const measuredText =
    opts.measuredDivergence !== null
      ? `${room.measured_actual.replaceAll("{value}", String(opts.measuredDivergence))} ${common.m3h_unit}`
      : "";
  return html`
    <div class="mv-split-slider-row">
      <span class="mv-split-slider-label is-${opts.side}">
        <ha-icon icon=${opts.icon} aria-hidden="true"></ha-icon>
        <span>${opts.label}</span>
      </span>
      <mv-airflow-slider
        class="mv-split-slider"
        .value=${live(view.effectiveAvailable ? (opts.preview ?? opts.target ?? 0) : 0)}
        .measured=${view.effectiveAvailable ? opts.measured : null}
        .measuredText=${measuredText}
        .max=${data.max_airflow}
        .tone=${opts.tone}
        .disabled=${disabled}
        .pending=${view.isPending}
        .paused=${opts.animPaused}
        .autoModulated=${view.isAutoModulated}
        .overrideHint=${opts.overrideHint}
        .showTicks=${false}
        .label=${_sliderLabel(data.name, opts.label)}
        .unitLabel=${common.m3h_unit}
        @airflow-preview=${(ev: CustomEvent<{ value: number }>) => {
          const next = finiteNumber(ev.detail?.value);
          if (disabled || next === null) return;
          opts.onPreview(next);
        }}
        @airflow-cancel=${opts.onCancel}
        @airflow-commit=${(ev: CustomEvent<{ value: number }>) => {
          const next = finiteNumber(ev.detail?.value);
          if (disabled || next === null) {
            ev.preventDefault();
            opts.onCancel();
            return;
          }
          opts.onCommit(next, ev);
        }}
      ></mv-airflow-slider>
    </div>
  `;
}

export function renderRoomSliders(
  view: RoomRenderView,
  opts: {
    readonly host: HTMLElement;
    readonly previewSupply: number | null;
    readonly previewExtract: number | null;
    readonly animPaused: boolean;
    readonly onSetSplitMode: (
      data: RoomOverviewPayload,
      nextSplit: boolean,
      splitNow: boolean,
    ) => void;
    readonly onPreviewChange: (patch: { supply?: number | null; extract?: number | null }) => void;
    readonly onCommitAirflow: (data: RoomOverviewPayload, supply: number, extract: number) => void;
  },
): TemplateResult {
  const {
    data,
    room,
    common,
    target,
    splitMode,
    isFrostLocked,
    canToggleLink,
    controlsDisabled,
    canControlAirflow,
    isAutomatedMode,
    supplyDivergence,
    extractDivergence,
    sliderTone,
  } = view;
  const baseDisabled = controlsDisabled || !canControlAirflow;
  const overrideHint = isAutomatedMode ? room.manual_override_preview : "";
  const coupledFallback = target.known ? coupledSliderValue(target) : null;
  const supplyTarget = splitMode ? target.supply : (target.supply ?? coupledFallback);
  const extractTarget = splitMode ? target.extract : (target.extract ?? coupledFallback);
  const supplyDisabled = baseDisabled || (splitMode && target.extract === null);
  const extractDisabled = baseDisabled || (splitMode && target.supply === null);
  const supplyTone: AirflowSliderTone = sliderTone === "intensive" ? "intensive" : "supply";
  const extractTone: AirflowSliderTone = sliderTone === "intensive" ? "intensive" : "extract";
  const linked = !splitMode;
  const linkFrostLocked = isFrostLocked && linked;
  const linkDisabled = controlsDisabled || !canToggleLink;
  const linkTitle = linkFrostLocked
    ? room.frost_split_blocked
    : `${linked ? room.coupled_label : room.uncoupled_label} — ${room.link_toggle_aria}`;

  return html`
    <div class="mv-slider-section">
      <div class="mv-slider-group ${splitMode ? "is-split" : "is-linked"}">
        ${renderCouplingBracket({
          linked,
          disabled: linkDisabled,
          locked: linkFrostLocked,
          ariaLabel: room.link_toggle_aria,
          title: linkTitle,
          onClick: () => opts.onSetSplitMode(data, !splitMode, splitMode),
        })}
        <div class="mv-slider-rows">
          ${_renderSplitSliderRow(view, {
            side: "supply",
            tone: supplyTone,
            icon: "mdi:home-import-outline",
            label: common.supply,
            preview: opts.previewSupply,
            target: supplyTarget,
            measured: data.supply_measured,
            measuredDivergence: supplyDivergence,
            sliderDisabled: supplyDisabled,
            animPaused: opts.animPaused,
            overrideHint,
            onPreview: (value) => {
              opts.onPreviewChange(
                splitMode ? { supply: value } : { supply: value, extract: value },
              );
            },
            onCancel: () => {
              opts.onPreviewChange(splitMode ? { supply: null } : { supply: null, extract: null });
            },
            onCommit: (value, ev) => {
              if (!splitMode) {
                opts.onCommitAirflow(data, value, value);
                return;
              }
              if (target.extract === null) return;
              if (
                isFrostSplitBlocked(data, clampAirflow(value, data.max_airflow), target.extract)
              ) {
                ev.preventDefault();
                opts.onPreviewChange({ supply: null });
                showToast(room.frost_split_blocked, { host: opts.host, kind: "warning" });
                return;
              }
              opts.onCommitAirflow(data, value, target.extract);
            },
          })}
          ${_renderSplitSliderRow(view, {
            side: "extract",
            tone: extractTone,
            icon: "mdi:home-export-outline",
            label: common.extract,
            preview: opts.previewExtract,
            target: extractTarget,
            measured: data.extract_measured,
            measuredDivergence: extractDivergence,
            sliderDisabled: extractDisabled,
            animPaused: opts.animPaused,
            overrideHint,
            onPreview: (value) => {
              opts.onPreviewChange(
                splitMode ? { extract: value } : { supply: value, extract: value },
              );
            },
            onCancel: () => {
              opts.onPreviewChange(splitMode ? { extract: null } : { supply: null, extract: null });
            },
            onCommit: (value, ev) => {
              if (!splitMode) {
                opts.onCommitAirflow(data, value, value);
                return;
              }
              if (target.supply === null) return;
              if (isFrostSplitBlocked(data, target.supply, clampAirflow(value, data.max_airflow))) {
                ev.preventDefault();
                opts.onPreviewChange({ extract: null });
                showToast(room.frost_split_blocked, { host: opts.host, kind: "warning" });
                return;
              }
              opts.onCommitAirflow(data, target.supply, value);
            },
          })}
        </div>
      </div>
    </div>
  `;
}

function _renderUnifiedModeDropdown(
  view: RoomRenderView,
  opts: {
    readonly host: HTMLElement;
    readonly animPaused: boolean;
    readonly modeMenuOpen: boolean;
    readonly onToggleModeMenu: (ev: MouseEvent) => void;
    readonly onModeTriggerKeydown: (ev: KeyboardEvent) => void;
    readonly onCloseModeMenu: (restoreFocus: boolean) => void;
    readonly onSelectMode: (data: RoomOverviewPayload, option: string) => void;
    readonly onSelectPreset: (data: RoomOverviewPayload, option: string) => void;
    readonly onToggleTimeProgram: (data: RoomOverviewPayload) => void;
  },
): TemplateResult {
  const {
    data,
    effectiveAvailable,
    room,
    common,
    target,
    modeBadge,
    modeMenuOptions,
    isAutomatedMode,
    isStopped,
    isIntensiveActive,
    timeProgramEntity,
    isTimeProgramActive,
    isTimeProgramPending,
    controlsDisabled,
  } = view;
  const {
    host,
    animPaused,
    modeMenuOpen,
    onToggleModeMenu,
    onModeTriggerKeydown,
    onCloseModeMenu,
    onSelectMode,
    onSelectPreset,
    onToggleTimeProgram,
  } = opts;
  const presetEntity = cleanEntityId(data.entities.preset_mode);
  const opEntity = cleanEntityId(data.entities.operation_mode);
  const hasPresets = data.preset_options.length > 0;
  const hasModes = modeMenuOptions.length > 0;
  const hasSchedule = Boolean(timeProgramEntity);
  const canInteractPresets = hasPresets && Boolean(presetEntity);
  const canInteractModes = hasModes && Boolean(opEntity);
  const triggerDisabled =
    controlsDisabled || (!canInteractPresets && !canInteractModes && !hasSchedule);

  const activePreset = resolveActivePreset(
    data,
    target,
    effectiveAvailable,
    isStopped,
    isAutomatedMode,
  );
  const triggerInfo = computeUnifiedTriggerInfo(
    data,
    target,
    effectiveAvailable,
    isStopped,
    isAutomatedMode,
    modeBadge,
    common,
  );

  const items: Array<MenuItemOption | MenuHeadingOption | "divider"> = [];

  if (hasPresets) {
    items.push({ kind: "heading", label: common.quick_mode, className: "mv-room-menu-heading" });
    const overrideActive = isIntensiveActive || data.external_override_active === true;
    for (const opt of data.preset_options) {
      const queuedAfterOverride = effectiveAvailable && data.preset_mode === opt && overrideActive;
      items.push({
        label: presetOptionLabel(opt, common),
        icon: presetOptionIcon(opt),
        meta: presetAirflowMeta(opt, data, common),
        active: activePreset === opt,
        disabled: controlsDisabled || !presetEntity,
        role: "menuitemradio",
        title: queuedAfterOverride ? room.preset_after_override : undefined,
        onSelect: () => {
          onCloseModeMenu(true);
          onSelectPreset(data, opt);
        },
      });
    }
  }

  if (hasModes) {
    if (items.length > 0) items.push("divider");
    items.push({
      kind: "heading",
      label: common.operation_mode,
      className: "mv-room-menu-heading",
    });
    const modeDisabled = controlsDisabled || !opEntity;
    const isManualBaseActive =
      effectiveAvailable &&
      !isAutomatedMode &&
      !isStopped &&
      !isIntensiveActive &&
      data.external_override_active !== true &&
      !(target.supply === null && target.extract === null) &&
      activePreset === null;
    const sensorOpts = modeMenuOptions.filter((opt) => isSensorControlledMode(opt));
    const programOpts = modeMenuOptions.filter((opt) => !isSensorControlledMode(opt));
    const toModeOption = (opt: string): MenuItemOption => ({
      label: operationModeOptionLabel(opt, common),
      icon: operationModeOptionIcon(opt),
      active: effectiveAvailable && data.operation_mode === opt,
      disabled: modeDisabled,
      role: "menuitemradio",
      onSelect: () => {
        onCloseModeMenu(true);
        onSelectMode(data, opt);
      },
    });
    items.push({
      label: room.mode_manual,
      icon: "mdi:fan",
      active: isManualBaseActive,
      disabled: modeDisabled,
      role: "menuitemradio",
      onSelect: () => {
        onCloseModeMenu(true);
        onSelectMode(data, "inactive");
      },
    });
    for (const opt of sensorOpts) items.push(toModeOption(opt));
    for (const opt of programOpts) items.push(toModeOption(opt));
  }

  if (hasSchedule) {
    if (items.length > 0) items.push("divider");
    const pendingCls = isTimeProgramPending
      ? ` mv-pending-pulse${animPaused ? " is-paused" : ""}`
      : "";
    items.push({
      label: common.time_program,
      icon: isTimeProgramPending ? "mdi:progress-clock" : "mdi:calendar-clock",
      meta: isTimeProgramActive ? room.schedule_state_on : room.schedule_state_off,
      active: isTimeProgramActive,
      disabled: controlsDisabled,
      role: "menuitemcheckbox",
      extraClass: `mv-schedule-menu-item${pendingCls}`,
      onSelect: () => {
        onCloseModeMenu(true);
        onToggleTimeProgram(data);
      },
    });
  }

  const triggerEl = host.shadowRoot?.querySelector<HTMLElement>(".mv-mode-trigger") ?? null;
  const triggerToneCls = triggerInfo.isPresetActive
    ? " is-active"
    : chipToneClass(triggerInfo.tone);
  const showScheduleIndicator =
    effectiveAvailable && hasSchedule && (isTimeProgramActive || isTimeProgramPending);
  const scheduleIndicatorPendingCls = isTimeProgramPending
    ? ` mv-pending-pulse${animPaused ? " is-paused" : ""}`
    : "";
  const scheduleNavPath = hasSchedule
    ? (view.settingsPath ?? (view.canNavigateTitle ? view.navPath : undefined))
    : undefined;
  if (scheduleNavPath) {
    if (items.length > 0) items.push("divider");
    items.push({
      label: room.schedule_configure,
      trailingIcon: "mdi:chevron-right",
      role: "menuitem",
      href: resolveRoomHref(scheduleNavPath, host),
      extraClass: "mv-room-menu-footer-link",
      onSelect: (ev: Event) => {
        onCloseModeMenu(false);
        if (view.settingsPath) {
          saveSettingsWorkspaceTarget(data.unit_key, "schedule", host);
        }
        handleSpaLinkClick(ev as MouseEvent, scheduleNavPath);
      },
    });
  }

  return html`
    <div class="mv-menu-anchor mv-mode-menu-anchor">
      <button
        type="button"
        class="mv-chip mv-mode-trigger${triggerToneCls}${modeMenuOpen ? " is-open" : ""}"
        aria-haspopup="menu"
        aria-expanded=${modeMenuOpen ? "true" : "false"}
        title=${room.mode_select_aria}
        ?disabled=${triggerDisabled}
        @click=${onToggleModeMenu}
        @keydown=${onModeTriggerKeydown}
      >
        <span class="mv-mode-trigger-main">
          <ha-icon icon=${triggerInfo.icon} aria-hidden="true"></ha-icon>
          <span class="mv-chip-truncate">${triggerInfo.label}</span>
          ${
            triggerInfo.meta
              ? html`<span class="mv-mode-trigger-meta">· ${triggerInfo.meta}</span>`
              : nothing
          }
        </span>
        <span class="mv-sr-only">
          (${room.mode_select_aria}${showScheduleIndicator ? `, ${room.schedule_chip_on}` : ""})
        </span>
        <span class="mv-mode-trigger-end" aria-hidden="true">
          ${
            showScheduleIndicator
              ? html`
                  <span
                    class="mv-mode-schedule-badge${scheduleIndicatorPendingCls}"
                    title=${room.schedule_chip_on}
                  >
                    <ha-icon
                      icon=${isTimeProgramPending ? "mdi:progress-clock" : "mdi:calendar-clock"}
                      aria-hidden="true"
                    ></ha-icon>
                  </span>
                `
              : nothing
          }
          <ha-icon
            class="mv-mode-chevron ${modeMenuOpen ? "is-open" : ""}"
            icon="mdi:chevron-down"
            aria-hidden="true"
          ></ha-icon>
        </span>
      </button>
      ${renderMenuPanel({
        open: modeMenuOpen,
        items,
        ariaLabel: room.mode_select_aria,
        align: "start",
        extraClass: "mv-mode-menu",
        onClose: () => onCloseModeMenu(false),
        restoreFocusTo: triggerEl,
      })}
    </div>
  `;
}

export function renderRoomToolbar(
  view: RoomRenderView,
  opts: {
    readonly host: HTMLElement;
    readonly busy: boolean;
    readonly animPaused: boolean;
    readonly modeMenuOpen: boolean;
    readonly onToggleModeMenu: (ev: MouseEvent) => void;
    readonly onModeTriggerKeydown: (ev: KeyboardEvent) => void;
    readonly onCloseModeMenu: (restoreFocus: boolean) => void;
    readonly onSelectMode: (data: RoomOverviewPayload, option: string) => void;
    readonly onSelectPreset: (data: RoomOverviewPayload, option: string) => void;
    readonly onToggleIntensive: (data: RoomOverviewPayload) => void;
    readonly onToggleTimeProgram: (data: RoomOverviewPayload) => void;
  },
): TemplateResult | typeof nothing {
  const {
    data,
    room,
    common,
    modeMenuOptions,
    timeProgramEntity,
    isIntensiveActive,
    controlsDisabled,
  } = view;
  const showUnifiedMenu = hasUnifiedModeMenu(data, modeMenuOptions, timeProgramEntity);
  const showIntensive = data.supports_intensive;
  if (!showUnifiedMenu && !showIntensive) return nothing;

  const intensiveEntity = cleanEntityId(data.entities.intensive);
  const intensiveMeta = showIntensive ? intensivePresetMeta(data, room, common) : null;
  const intensiveBaseTip =
    data.external_override_active === true && !isIntensiveActive
      ? room.external_override_tooltip
      : room.intensive_tooltip;
  const intensiveTitle = intensiveMeta
    ? `${intensiveMeta} — ${intensiveBaseTip}`
    : intensiveBaseTip;
  const controlsClass =
    showUnifiedMenu && showIntensive
      ? "mv-controls-row"
      : showUnifiedMenu
        ? "mv-controls-row is-menu-only"
        : "mv-controls-row is-single-control";

  return html`
    <div class="mv-room-toolbar" aria-busy=${opts.busy ? "true" : nothing}>
      <div class=${controlsClass} role="group" aria-label=${common.quick_mode}>
        ${showUnifiedMenu ? _renderUnifiedModeDropdown(view, opts) : nothing}
        ${
          showIntensive
            ? html`
                <button
                  type="button"
                  class="mv-btn-secondary mv-intensive-btn ${isIntensiveActive ? "is-active" : ""}"
                  aria-pressed=${isIntensiveActive ? "true" : "false"}
                  title=${intensiveTitle}
                  ?disabled=${
                    controlsDisabled ||
                    !intensiveEntity ||
                    (data.external_override_active === true && !isIntensiveActive)
                  }
                  @click=${() => opts.onToggleIntensive(data)}
                >
                  <ha-icon icon="mdi:fan-plus" aria-hidden="true"></ha-icon>
                  <span>${common.intensive}</span>
                </button>
              `
            : nothing
        }
      </div>
    </div>
  `;
}

export function renderRoomAlerts(
  host: HTMLElement,
  alerts: readonly AlertItemPayload[],
  unitName: string,
): TemplateResult {
  const visibleAlerts = alerts.filter((alert) => alert.title.trim() || alert.detail.trim());
  return html`
    <div
      class="mv-alert-stack ${visibleAlerts.length === 0 ? "is-empty" : ""}"
      role="status"
      aria-live="polite"
    >
      ${visibleAlerts.map((alert) => {
        const entityId = cleanEntityId(alert.entity_id);
        return renderAlertRow({
          severity: alert.severity,
          icon: alert.code === "unit_initializing" ? "mdi:progress-clock" : undefined,
          title: stripUnitAlertPrefix(alert.title, unitName),
          detail: alert.detail,
          onClick: entityId ? () => dispatchMoreInfo(host, entityId) : undefined,
        });
      })}
    </div>
  `;
}
