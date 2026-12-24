/**
 * Shared Lit chrome templates for Meltem Modbus Lovelace cards
 * (loading skeleton, empty state, error/dismissible banners, card chrome guard,
 * card headers, alert rows, and polymorphic entity chips).
 */

import { html, nothing, type TemplateResult } from "lit";

import { COMMON_UI_I18N } from "../generated/i18n/common.ts";
import type { AlertSeverity } from "../types.ts";
import { type ChipTone, dispatchMoreInfo, resolveCardLabels } from "./shared.ts";

/** Map a semantic chip tone to its CSS modifier class (`""` for neutral). */
export function chipToneClass(tone: ChipTone | "subtle" | "muted" | "" | undefined): string {
  if (!tone || tone === "neutral") return "";
  return ` is-${tone}`;
}

/** Render an accessible error box (`role="alert"`) with a retry button. */
export function renderErrorBox(
  message: string,
  retryLabel: string,
  onRetry: () => void,
): TemplateResult {
  return html`
    <div class="mv-error-box" role="alert">
      <span class="mv-error-msg">
        <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
        <span>${message}</span>
      </span>
      <button type="button" class="mv-retry-btn" @click=${onRetry}>
        <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
        <span>${retryLabel}</span>
      </button>
    </div>
  `;
}

/** Render an accessible action error box (`role="alert"`) with a dismiss button. */
export function renderDismissibleErrorBox(
  message: string,
  closeLabel: string,
  onDismiss: () => void,
  role: string | null = "alert",
): TemplateResult {
  return html`
    <div class="mv-error-box" role=${role || nothing}>
      <span class="mv-error-msg">
        <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
        <span>${message}</span>
      </span>
      <button type="button" class="mv-retry-btn" @click=${onDismiss}>${closeLabel}</button>
    </div>
  `;
}

/** Render an inline post-load error banner when a refresh fails after initial data loaded. */
export function renderPostLoadErrorBanner(
  error: string | null | undefined,
  retryLabel: string,
  onRetry: () => void,
): TemplateResult | typeof nothing {
  if (!error) return nothing;
  return renderErrorBox(error, retryLabel, onRetry);
}

/** Render a calm empty-state message with a decorative MDI icon. */
export function renderEmptyState(
  message: string,
  icon = "mdi:information-outline",
): TemplateResult {
  return html`
    <div class="mv-empty-state">
      <ha-icon icon=${icon} aria-hidden="true"></ha-icon>
      <span>${message}</span>
    </div>
  `;
}

/** Render a zero-CLS pulsing loading skeleton with `aria-busy="true"`. */
export function renderCardSkeleton(heights: readonly number[], ariaLabel?: string): TemplateResult {
  return html`
    <div class="mv-skeleton" aria-busy="true" aria-label=${ariaLabel || nothing}>
      ${heights.map(
        (height, idx) =>
          html`<div
            class="mv-skel-box"
            style=${idx === 0 && heights.length > 1 ? `height:${height}px;width:45%` : `height:${height}px`}
          ></div>`,
      )}
    </div>
  `;
}

export interface CardChromeStateOptions {
  loading: boolean;
  hasData: boolean;
  error: string | null;
  lang: string;
  skeletonHeights: readonly number[];
  onRetry: () => void;
  emptyMessage?: string | null;
  emptyIcon?: string;
  /** When true, show error state ahead of loading when both lack data. */
  errorFirst?: boolean;
}

/**
 * Render the standard `<ha-card class="is-chrome-state">` preamble for loading,
 * initial-error, and empty card states, or return `null` when ready to render body.
 */
export function renderCardChromeState(opts: CardChromeStateOptions): TemplateResult | null {
  const common = resolveCardLabels(COMMON_UI_I18N, opts.lang);
  if (opts.errorFirst && opts.error && !opts.hasData) {
    return html`
      <ha-card class="is-chrome-state">
        ${renderErrorBox(opts.error, common.retry, opts.onRetry)}
      </ha-card>
    `;
  }
  if (opts.loading && !opts.hasData) {
    return html`
      <ha-card class="is-chrome-state">
        ${renderCardSkeleton(opts.skeletonHeights, common.loading)}
      </ha-card>
    `;
  }
  if (opts.error && !opts.hasData) {
    return html`
      <ha-card class="is-chrome-state">
        ${renderErrorBox(opts.error, common.retry, opts.onRetry)}
      </ha-card>
    `;
  }
  if (!opts.hasData || opts.emptyMessage) {
    return html`
      <ha-card class="is-chrome-state">
        ${renderEmptyState(opts.emptyMessage ?? common.no_units, opts.emptyIcon)}
      </ha-card>
    `;
  }
  return null;
}

export interface CardHeaderOptions {
  icon: string;
  title: string;
  titleSuffix?: TemplateResult | typeof nothing;
  trailing?: TemplateResult | typeof nothing;
  headerClass?: string;
  titleClass?: string;
  /** Render the title wrapper as a semantic `<h2>` instead of a `<div>`. */
  heading?: boolean;
}

/** Render a standard Tier-0 `.mv-card-header` bar. */
export function renderCardHeader(opts: CardHeaderOptions): TemplateResult {
  const headerCls = opts.headerClass ? `mv-card-header ${opts.headerClass}` : "mv-card-header";
  const titleCls = opts.titleClass ? `mv-card-title ${opts.titleClass}` : "mv-card-title";
  const titleBody = html`
    <ha-icon icon=${opts.icon} aria-hidden="true"></ha-icon>
    <span>${opts.title}</span>
    ${opts.titleSuffix ?? nothing}
  `;
  return html`
    <div class=${headerCls}>
      ${opts.heading ? html`<h2 class=${titleCls}>${titleBody}</h2>` : html`<div class=${titleCls}>${titleBody}</div>`}
      ${opts.trailing ?? nothing}
    </div>
  `;
}

/** Default MDI icon for a Meltem alert severity level. */
export function alertSeverityIcon(severity: AlertSeverity): string {
  if (severity === "error") return "mdi:alert-circle-outline";
  if (severity === "warning") return "mdi:alert-outline";
  return "mdi:information-outline";
}

export interface AlertRowOptions {
  severity: AlertSeverity;
  icon?: string;
  title: string;
  detail?: string | null;
  extraClass?: string;
  titleClass?: string;
  action?: TemplateResult | typeof nothing;
  role?: string;
  onClick?: () => void;
}

/** Render a standard Tier-1 `.mv-alert-row` item (polymorphic `<button>` when `onClick` is set). */
export function renderAlertRow(opts: AlertRowOptions): TemplateResult {
  const icon = opts.icon ?? alertSeverityIcon(opts.severity);
  const cls = opts.extraClass
    ? `mv-alert-row sev-${opts.severity} ${opts.extraClass}`
    : `mv-alert-row sev-${opts.severity}`;
  const titleCls = opts.titleClass ?? "mv-alert-row-title";
  const textContent = html`
    <span class=${titleCls}>${opts.title}</span>
    ${opts.detail ? html`<span class="mv-alert-row-detail">${opts.detail}</span>` : nothing}
  `;
  if (opts.onClick) {
    return html`
      <button type="button" class=${cls} @click=${opts.onClick}>
        <ha-icon class="mv-alert-row-icon" icon=${icon} aria-hidden="true"></ha-icon>
        <span class="mv-alert-row-text">${textContent}</span>
        ${opts.action ?? nothing}
      </button>
    `;
  }
  return html`
    <div class=${cls} role=${opts.role || nothing}>
      <ha-icon class="mv-alert-row-icon" icon=${icon} aria-hidden="true"></ha-icon>
      <div class="mv-alert-row-text">${textContent}</div>
      ${opts.action ?? nothing}
    </div>
  `;
}

export interface EntityChipOptions {
  entityId?: string | null;
  icon?: string;
  label: string | TemplateResult;
  tone?: ChipTone | "subtle" | "muted";
  compact?: boolean;
  muted?: boolean;
  extraClass?: string;
  title?: string;
  ariaLabel?: string;
  onClick?: (ev: Event) => void;
  trailing?: TemplateResult | typeof nothing;
}

/**
 * Render a polymorphic `.mv-chip`: `<button type="button">` when backed by an
 * `entityId` or explicit `onClick`, or non-interactive `<span>` otherwise.
 */
export function renderEntityChip(host: EventTarget, opts: EntityChipOptions): TemplateResult {
  const parts = ["mv-chip"];
  if (opts.compact) parts.push("is-compact");
  if (opts.muted) parts.push("is-muted");
  const toneCls = chipToneClass(opts.tone).trim();
  if (toneCls) parts.push(toneCls);
  if (opts.extraClass) parts.push(opts.extraClass);
  const cls = parts.join(" ");

  const inner = html`
    ${opts.icon ? html`<ha-icon icon=${opts.icon} aria-hidden="true"></ha-icon>` : nothing}
    ${typeof opts.label === "string" ? html`<span>${opts.label}</span>` : opts.label}
    ${opts.trailing ?? nothing}
  `;

  const entityId = opts.entityId?.trim() || "";
  if (entityId || opts.onClick) {
    const handleClick = opts.onClick ?? (() => dispatchMoreInfo(host, entityId));
    return html`
      <button
        type="button"
        class=${cls}
        title=${opts.title || nothing}
        aria-label=${opts.ariaLabel || nothing}
        @click=${handleClick}
      >
        ${inner}
      </button>
    `;
  }
  return html`
    <span class=${cls} title=${opts.title || nothing} aria-label=${opts.ariaLabel || nothing}>
      ${inner}
    </span>
  `;
}
