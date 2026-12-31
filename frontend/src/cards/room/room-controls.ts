/**
 * Stateless header, hero, airflow slider, preset toolbar, and alert templates
 * for `custom:meltem-room-card`.
 */

import { html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import type { AirflowSliderTone } from "../../components/airflow_slider.ts";
import type { AlertItemPayload, RoomOverviewPayload } from "../../generated/ws_types.ts";
import { cleanEntityId, finiteNumber } from "../../shared/format.ts";
import { showToast } from "../../toast.ts";
import {
  chipToneClass,
  type IconBadgeTone,
  iconBadgeToneClass,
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
  coupledSliderValue,
  type EffectiveTargetPair,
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
      <ha-icon icon="mdi:information-outline" aria-hidden="true"></ha-icon>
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

function _renderHeaderModeControl(
  view: RoomRenderView,
  opts: {
    readonly host: HTMLElement;
    readonly modeMenuOpen: boolean;
    readonly onToggleModeMenu: (ev: MouseEvent) => void;
    readonly onModeTriggerKeydown: (ev: KeyboardEvent) => void;
    readonly onCloseModeMenu: (restoreFocus: boolean) => void;
    readonly onSelectMode: (data: RoomOverviewPayload, option: string) => void;
  },
): TemplateResult {
  const {
    data,
    effectiveAvailable,
    room,
    common,
    modeBadge,
    modeMenuOptions,
    isAutomatedMode,
    isStopped,
    isIntensiveActive,
    controlsDisabled,
  } = view;
  const {
    host,
    modeMenuOpen,
    onToggleModeMenu,
    onModeTriggerKeydown,
    onCloseModeMenu,
    onSelectMode,
  } = opts;
  if (modeMenuOptions.length === 0 || !effectiveAvailable) {
    return renderEntityChip(host, {
      icon: modeBadge.icon,
      label: modeBadge.label,
      tone: modeBadge.tone,
      muted: isRoomInitializing(data),
      extraClass: modeMenuOptions.length > 0 ? "mv-mode-trigger" : undefined,
    });
  }

  const opEntity = cleanEntityId(data.entities.operation_mode);
  const triggerDisabled = controlsDisabled || !opEntity;
  const isManualActive = effectiveAvailable && !isAutomatedMode && !isStopped && !isIntensiveActive;
  const sensorOpts = modeMenuOptions.filter((opt) => isSensorControlledMode(opt));
  const programOpts = modeMenuOptions.filter((opt) => !isSensorControlledMode(opt));
  const toMenuOption = (opt: string): MenuItemOption => ({
    label: operationModeOptionLabel(opt, common),
    icon: operationModeOptionIcon(opt),
    active: effectiveAvailable && data.operation_mode === opt,
    disabled: triggerDisabled,
    onSelect: () => {
      onCloseModeMenu(true);
      onSelectMode(data, opt);
    },
  });
  const items: Array<MenuItemOption | "divider"> = [
    {
      label: room.mode_manual,
      icon: "mdi:fan",
      active: isManualActive,
      disabled: triggerDisabled,
      onSelect: () => {
        onCloseModeMenu(true);
        onSelectMode(data, "inactive");
      },
    },
    ...sensorOpts.map(toMenuOption),
    ...(sensorOpts.length > 0 && programOpts.length > 0 ? (["divider"] as const) : []),
    ...programOpts.map(toMenuOption),
  ];

  const triggerEl = host.shadowRoot?.querySelector<HTMLElement>(".mv-mode-trigger") ?? null;

  return html`
    <div class="mv-menu-anchor mv-mode-menu-anchor">
      <button
        type="button"
        class="mv-chip mv-mode-trigger${chipToneClass(modeBadge.tone)}${modeMenuOpen ? " is-open" : ""}"
        aria-haspopup="menu"
        aria-expanded=${modeMenuOpen ? "true" : "false"}
        title=${room.mode_select_aria}
        ?disabled=${triggerDisabled}
        @click=${onToggleModeMenu}
        @keydown=${onModeTriggerKeydown}
      >
        <ha-icon icon=${modeBadge.icon} aria-hidden="true"></ha-icon>
        <span class="mv-chip-truncate">${modeBadge.label}</span>
        <span class="mv-sr-only"> (${room.mode_select_aria})</span>
        <ha-icon
          class="mv-mode-chevron ${modeMenuOpen ? "is-open" : ""}"
          icon="mdi:chevron-down"
          aria-hidden="true"
        ></ha-icon>
      </button>
      ${renderMenuPanel({
        open: modeMenuOpen,
        items,
        ariaLabel: room.mode_select_aria,
        align: "end",
        extraClass: "mv-mode-menu",
        onClose: () => onCloseModeMenu(false),
        restoreFocusTo: triggerEl,
      })}
    </div>
  `;
}

function _renderScheduleChip(
  view: RoomRenderView,
  animPaused: boolean,
  onToggleTimeProgram: (data: RoomOverviewPayload) => void,
): TemplateResult | typeof nothing {
  const {
    data,
    room,
    timeProgramEntity,
    isTimeProgramActive,
    isTimeProgramPending,
    controlsDisabled,
  } = view;
  if (!timeProgramEntity) return nothing;
  const label = isTimeProgramActive ? room.schedule_chip_on : room.schedule_chip_off;
  const ariaLabel = room.schedule_toggle_aria;
  const title = `${label} — ${room.schedule_toggle_aria}`;
  const pendingCls = isTimeProgramPending
    ? ` mv-pending-pulse${animPaused ? " is-paused" : ""}`
    : "";
  const stateCls = isTimeProgramActive ? "is-active" : "is-muted";
  return html`
    <button
      type="button"
      class="mv-chip mv-schedule-chip ${stateCls}${pendingCls}"
      aria-pressed=${isTimeProgramActive ? "true" : "false"}
      aria-label=${ariaLabel}
      title=${title}
      ?disabled=${controlsDisabled}
      @click=${() => onToggleTimeProgram(data)}
    >
      <ha-icon
        icon=${isTimeProgramPending ? "mdi:progress-clock" : "mdi:calendar-clock"}
        aria-hidden="true"
      ></ha-icon>
      <span class="mv-schedule-dot" aria-hidden="true"></span>
      <span class="mv-schedule-label" aria-hidden="true">${label}</span>
    </button>
  `;
}

export function renderRoomHeader(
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
    readonly onToggleTimeProgram: (data: RoomOverviewPayload) => void;
    readonly onTogglePower: (data: RoomOverviewPayload) => void;
  },
): TemplateResult {
  const {
    data,
    common,
    badgeTone,
    fanVisual,
    showProfileBadge,
    navPath,
    canNavigateTitle,
    moreInfoEntity,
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
        ${_renderHeaderModeControl(view, opts)}
        ${_renderScheduleChip(view, opts.animPaused, opts.onToggleTimeProgram)}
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
  },
): TemplateResult {
  const {
    data,
    common,
    headline,
    inlineWriteBadge,
    isPreviewing,
    showBalanceApply,
    compact,
    showHeader,
    splitMode,
    effectiveAvailable,
    isStopped,
  } = view;
  const showBalanceDelta =
    !inlineWriteBadge &&
    !showBalanceApply &&
    headline.mode === "split" &&
    Boolean(headline.balanceDelta);
  const balanceEntity = cleanEntityId(data.entities.airflow_balance);
  const balanceFullLabel = headline.balanceDelta
    ? headline.balanceDelta === common.balanced
      ? common.balanced
      : common.balance_delta.replaceAll("{delta}", headline.balanceDelta)
    : "";
  const writeChip = renderRoomInlineWriteChip(view, "hero", opts.animPaused);
  const hasLeftChip =
    Boolean(inlineWriteBadge) || (showBalanceDelta && Boolean(headline.balanceDelta));
  const quietHeroLabel =
    !splitMode &&
    effectiveAvailable &&
    !isStopped &&
    (headline.mode === "balanced" || headline.mode === "pending_balanced")
      ? `${common.airflow} · ${common.balanced}`
      : common.airflow;

  return html`
    <div class="mv-hero-row">
      <div class="mv-hero-status-slot ${headline.mode === "split" ? "is-split" : ""}">
        ${writeChip}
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
            : html`
                <span class="mv-hero-primary">
                  <span
                    class="mv-hero-value ${
                      headline.mode === "unavailable" || headline.mode === "unknown"
                        ? "is-muted"
                        : ""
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
                              <span class="mv-sr-only">
                                ${
                                  data.gateway_connected === false
                                    ? common.gateway_offline
                                    : isRoomInitializing(data)
                                      ? common.initializing
                                      : common.unavailable
                                }
                              </span>
                            `
                          : headline.mode === "pending_balanced"
                            ? html`<bdi dir="ltr">${headline.primary}</bdi>`
                            : headline.primary
                    }
                  </span>
                  ${
                    headline.secondary
                      ? html`<span
                          class="mv-hero-unit"
                          aria-hidden=${
                            headline.mode === "unavailable" || headline.mode === "unknown"
                              ? "true"
                              : nothing
                          }
                        >${headline.secondary}</span>`
                      : nothing
                  }
                </span>
              `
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
    readonly onBalanceApply: (data: RoomOverviewPayload, target: number) => void;
  },
): TemplateResult | typeof nothing {
  const {
    data,
    room,
    common,
    target,
    writeBadge,
    isFrostLocked,
    showBalanceApply,
    canRetryWrite,
    controlsDisabled,
  } = view;
  const persistentWriteBadge =
    writeBadge && !isTransientWriteStatus(writeBadge.status) ? writeBadge : null;
  const isTerminalIssue =
    persistentWriteBadge !== null && isTerminalWriteIssue(persistentWriteBadge.status);
  const coupledTarget = coupledSliderValue(target);
  const showFrostNotice = isFrostLocked;

  if (!persistentWriteBadge && !showBalanceApply && !showFrostNotice) return nothing;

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
      ${
        showBalanceApply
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
            icon: "mdi:arrow-right-circle-outline",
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
            icon: "mdi:arrow-left-circle-outline",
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
      ${renderRoomMeasuredNote(view)}
    </div>
  `;
}

export function renderRoomToolbar(
  view: RoomRenderView,
  opts: {
    readonly busy: boolean;
    readonly onSelectPreset: (data: RoomOverviewPayload, option: string) => void;
    readonly onToggleIntensive: (data: RoomOverviewPayload) => void;
  },
): TemplateResult | typeof nothing {
  const { data, room, common, isStopped, isAutomatedMode, isIntensiveActive, controlsDisabled } =
    view;
  const totalControls = data.preset_options.length + (data.supports_intensive ? 1 : 0);
  if (totalControls === 0) return nothing;
  const presetEntity = cleanEntityId(data.entities.preset_mode);
  const intensiveEntity = cleanEntityId(data.entities.intensive);
  const intensiveActive = isIntensiveActive;
  const presetMetas = data.preset_options.map((opt) => presetAirflowMeta(opt, data, common));
  const intensiveMeta = data.supports_intensive ? intensivePresetMeta(data, room, common) : null;
  const hasTwoLine = presetMetas.some((meta) => meta !== null) || intensiveMeta !== null;
  const twoLineCls = hasTwoLine ? " is-two-line" : "";
  const controlsClass = [
    "mv-controls-row",
    totalControls >= 4 ? "has-grid-wrap" : "",
    totalControls === 1 ? "is-single-control" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return html`
    <div class="mv-room-toolbar" aria-busy=${opts.busy ? "true" : nothing}>
      <div
        class=${controlsClass}
        style=${`--mv-preset-cols:${totalControls}`}
        role="group"
        aria-label=${common.quick_mode}
      >
        ${data.preset_options.map((opt, idx) => {
          const overrideActive = isIntensiveActive || data.external_override_active === true;
          const active =
            view.effectiveAvailable &&
            data.preset_mode === opt &&
            !isStopped &&
            !isAutomatedMode &&
            !overrideActive;
          const queuedAfterOverride =
            view.effectiveAvailable && data.preset_mode === opt && overrideActive;
          const subLabel = presetMetas[idx];
          return html`
            <button
              type="button"
              class="mv-btn-secondary mv-preset-btn${twoLineCls} ${active ? "is-active" : ""}"
              aria-pressed=${active ? "true" : "false"}
              title=${queuedAfterOverride ? room.preset_after_override : nothing}
              ?disabled=${controlsDisabled || !presetEntity}
              @click=${() => opts.onSelectPreset(data, opt)}
            >
              <span class="mv-preset-main">
                <ha-icon icon=${presetOptionIcon(opt)} aria-hidden="true"></ha-icon>
                <span class="mv-preset-label">${presetOptionLabel(opt, common)}</span>
              </span>${subLabel ? html` <span class="mv-preset-sub">${subLabel}</span>` : nothing}
            </button>
          `;
        })}
        ${
          data.supports_intensive
            ? html`
                <button
                  type="button"
                  class="mv-btn-secondary mv-preset-btn mv-intensive-btn${twoLineCls} ${
                    intensiveActive ? "is-active" : ""
                  }"
                  aria-pressed=${intensiveActive ? "true" : "false"}
                  title=${
                    data.external_override_active === true && !intensiveActive
                      ? room.external_override_tooltip
                      : room.intensive_tooltip
                  }
                  ?disabled=${
                    controlsDisabled ||
                    !intensiveEntity ||
                    (data.external_override_active === true && !intensiveActive)
                  }
                  @click=${() => opts.onToggleIntensive(data)}
                >
                  <span class="mv-preset-main">
                    <ha-icon icon="mdi:fan-plus" aria-hidden="true"></ha-icon>
                    <span class="mv-preset-label">${common.intensive}</span>
                  </span>${intensiveMeta ? html` <span class="mv-preset-sub">${intensiveMeta}</span>` : nothing}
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
