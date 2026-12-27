/**
 * Shared Lit chrome templates for Meltem Modbus Lovelace cards
 * (loading skeleton, empty state, error/dismissible banners, card chrome guard,
 * card headers, alert rows, polymorphic entity chips, and external links).
 */

import { html, nothing, type TemplateResult } from "lit";

import { COMMON_UI_I18N } from "../generated/i18n/common.ts";
import type { AlertSeverity } from "../types.ts";
import { type ChipTone, dispatchMoreInfo, resolveCardLabels } from "./shared.ts";

export type ChipToneOption = ChipTone | "subtle" | "muted";

const _CHIP_TONE_CLASSES: Readonly<Record<Exclude<ChipToneOption, "neutral">, string>> = {
  ok: " is-ok",
  warn: " is-warn",
  error: " is-error",
  info: " is-info",
  subtle: " is-subtle",
  muted: " is-muted",
};

const _DEFAULT_EMPTY_ICON = "mdi:information-outline";
const _DEFAULT_SKEL_HEIGHT = 16;
const _EXT_URL_CONTROL_RE = /\p{Cc}/u;

function _normalizeAlertSeverity(
  severity: AlertSeverity | string | null | undefined,
): AlertSeverity {
  if (severity === "error" || severity === "warning") return severity;
  return "info";
}

function _renderErrorBox(
  message: string,
  role: string | null,
  action: TemplateResult | typeof nothing,
): TemplateResult | typeof nothing {
  const cleanMessage = message.trim();
  if (!cleanMessage) return nothing;
  const cleanRole = role?.trim() || "";
  return html`
    <div class="mv-error-box" role=${cleanRole || nothing}>
      <span class="mv-error-msg">
        <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
        <span>${cleanMessage}</span>
      </span>
      ${action}
    </div>
  `;
}

/** Map a semantic chip tone to its CSS modifier class (`""` for neutral or unknown values). */
export function chipToneClass(tone: ChipToneOption | "" | null | undefined): string {
  if (typeof tone !== "string") return "";
  const normalized = tone.trim();
  if (!Object.hasOwn(_CHIP_TONE_CLASSES, normalized)) return "";
  return _CHIP_TONE_CLASSES[normalized as Exclude<ChipToneOption, "neutral">];
}

/** Render an accessible error box (`role="alert"`) with an optional retry button. */
export function renderErrorBox(
  message: string,
  retryLabel?: string | null,
  onRetry?: (() => void) | null,
): TemplateResult | typeof nothing {
  return _renderErrorBox(
    message,
    "alert",
    onRetry
      ? html`
          <button type="button" class="mv-retry-btn" @click=${onRetry}>
            <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
            <span>${retryLabel?.trim() || COMMON_UI_I18N.en.retry}</span>
          </button>
        `
      : nothing,
  );
}

/**
 * Render an accessible action error box (`role="alert"` by default) with an
 * optional dismiss button. Pass `role = null` when mounted inside an outer
 * persistent `role="alert"` live region.
 */
export function renderDismissibleErrorBox(
  message: string,
  closeLabel?: string | null,
  onDismiss?: (() => void) | null,
  role: string | null = "alert",
): TemplateResult | typeof nothing {
  const action = onDismiss
    ? html`<button type="button" class="mv-retry-btn" @click=${onDismiss}>${
        closeLabel?.trim() || COMMON_UI_I18N.en.close
      }</button>`
    : nothing;
  return _renderErrorBox(message, role, action);
}

/** Render an inline post-load error banner when a refresh fails after initial data loaded. */
export function renderPostLoadErrorBanner(
  error: string | null | undefined,
  retryLabel?: string | null,
  onRetry?: (() => void) | null,
): TemplateResult | typeof nothing {
  if (!error) return nothing;
  return renderErrorBox(error, retryLabel, onRetry);
}

/** Render a calm empty-state status message with a decorative MDI icon. */
export function renderEmptyState(
  message: string,
  icon?: string | null,
): TemplateResult | typeof nothing {
  const cleanMessage = message.trim();
  if (!cleanMessage) return nothing;
  const cleanIcon = icon?.trim() || _DEFAULT_EMPTY_ICON;
  return html`
    <div class="mv-empty-state" role="status">
      <ha-icon icon=${cleanIcon} aria-hidden="true"></ha-icon>
      <span>${cleanMessage}</span>
    </div>
  `;
}

/** Render a zero-CLS pulsing loading skeleton with `role="status"` and `aria-busy="true"`. */
export function renderCardSkeleton(
  heights: readonly number[],
  ariaLabel?: string | null,
): TemplateResult {
  const cleanLabel = ariaLabel?.trim() || "";
  return html`
    <div
      class="mv-skeleton"
      role="status"
      aria-busy="true"
      aria-label=${cleanLabel || nothing}
    >
      ${heights.map((rawHeight, idx) => {
        const height =
          Number.isFinite(rawHeight) && rawHeight > 0
            ? Math.max(1, Math.round(rawHeight))
            : _DEFAULT_SKEL_HEIGHT;
        return html`<div
          class="mv-skel-box"
          style=${idx === 0 && heights.length > 1 ? `height:${height}px;width:45%` : `height:${height}px`}
        ></div>`;
      })}
    </div>
  `;
}

export interface CardChromeStateOptions {
  readonly loading: boolean;
  readonly hasData: boolean;
  readonly error?: string | null;
  readonly lang?: string | null;
  readonly skeletonHeights: readonly number[];
  readonly onRetry?: (() => void) | null;
  readonly emptyMessage?: string | null;
  readonly emptyIcon?: string | null;
  /** When true, show error state ahead of loading when both lack data. */
  readonly errorFirst?: boolean;
}

/**
 * Render the standard `<ha-card class="is-chrome-state">` preamble for loading,
 * initial-error, and empty card states, or return `null` when ready to render body.
 */
export function renderCardChromeState(opts: CardChromeStateOptions): TemplateResult | null {
  const common = resolveCardLabels(COMMON_UI_I18N, opts.lang);
  const errorMessage = opts.error?.trim() || null;
  const emptyMessage = opts.emptyMessage?.trim() || null;

  if (!opts.hasData) {
    if (opts.loading && !(opts.errorFirst && errorMessage)) {
      return html`
        <ha-card class="is-chrome-state">
          ${renderCardSkeleton(opts.skeletonHeights, common.loading)}
        </ha-card>
      `;
    }
    if (errorMessage) {
      return html`
        <ha-card class="is-chrome-state">
          ${renderErrorBox(errorMessage, common.retry, opts.onRetry)}
        </ha-card>
      `;
    }
  }
  if (!opts.hasData || emptyMessage) {
    return html`
      <ha-card class="is-chrome-state">
        ${renderEmptyState(emptyMessage ?? common.no_units, opts.emptyIcon)}
      </ha-card>
    `;
  }
  return null;
}

export interface CardHeaderOptions {
  readonly icon?: string | null;
  readonly title: string;
  readonly titleSuffix?: TemplateResult | typeof nothing | null;
  readonly trailing?: TemplateResult | typeof nothing | null;
  /** Render the title wrapper as a semantic `<h2>` instead of a `<div>`. */
  readonly heading?: boolean;
}

/** Render a standard Tier-0 `.mv-card-header` bar. */
export function renderCardHeader(opts: CardHeaderOptions): TemplateResult {
  const icon = opts.icon?.trim() || "";
  const title = opts.title.trim();
  const hasSuffix = Boolean(opts.titleSuffix && opts.titleSuffix !== nothing);
  const titleBody = html`
    ${icon ? html`<ha-icon icon=${icon} aria-hidden="true"></ha-icon>` : nothing}
    ${title ? html`<span>${title}</span>` : nothing}
    ${hasSuffix ? opts.titleSuffix : nothing}
  `;
  const useHeading = opts.heading === true && (Boolean(title) || hasSuffix);
  return html`
    <div class="mv-card-header">
      ${useHeading ? html`<h2 class="mv-card-title">${titleBody}</h2>` : html`<div class="mv-card-title">${titleBody}</div>`}
      ${opts.trailing ?? nothing}
    </div>
  `;
}

/** Default MDI icon for a Meltem alert severity level. */
export function alertSeverityIcon(severity: AlertSeverity | string | null | undefined): string {
  const normalized = _normalizeAlertSeverity(severity);
  if (normalized === "error") return "mdi:alert-circle-outline";
  if (normalized === "warning") return "mdi:alert-outline";
  return "mdi:information-outline";
}

export interface AlertRowOptions {
  readonly severity: AlertSeverity;
  readonly icon?: string | null;
  readonly title: string;
  readonly detail?: string | null;
  readonly extraClass?: string | null;
  readonly titleClass?: string | null;
  readonly action?: TemplateResult | typeof nothing | null;
  readonly role?: string | null;
  readonly onClick?: ((ev: MouseEvent) => void) | null;
}

/**
 * Render a standard Tier-1 `.mv-alert-row` item (polymorphic `<button>` when
 * `onClick` is set, non-interactive `<div>` otherwise).
 */
export function renderAlertRow(opts: AlertRowOptions): TemplateResult | typeof nothing {
  const title = opts.title.trim();
  const detail = opts.detail?.trim() || "";
  if (!title && !detail) return nothing;

  const severity = _normalizeAlertSeverity(opts.severity);
  const icon = opts.icon?.trim() || alertSeverityIcon(severity);
  const extraClass = opts.extraClass?.trim() || "";
  const cls = extraClass
    ? `mv-alert-row sev-${severity} ${extraClass}`
    : `mv-alert-row sev-${severity}`;
  const titleCls = opts.titleClass?.trim() || "mv-alert-row-title";
  const textContent = html`
    ${title ? html`<span class=${titleCls}>${title}</span>` : nothing}
    ${detail ? html`<span class="mv-alert-row-detail">${detail}</span>` : nothing}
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
  const role = opts.role?.trim() || "";
  return html`
    <div class=${cls} role=${role || nothing}>
      <ha-icon class="mv-alert-row-icon" icon=${icon} aria-hidden="true"></ha-icon>
      <div class="mv-alert-row-text">${textContent}</div>
      ${opts.action ?? nothing}
    </div>
  `;
}

export interface EntityChipOptions {
  readonly entityId?: string | null;
  readonly icon?: string | null;
  readonly label: string | TemplateResult;
  readonly tone?: ChipToneOption | "" | null;
  readonly compact?: boolean;
  readonly muted?: boolean;
  readonly extraClass?: string | null;
  readonly title?: string | null;
  readonly ariaLabel?: string | null;
  readonly onClick?: ((ev: Event) => void) | null;
  readonly trailing?: TemplateResult | typeof nothing | null;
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
  if (toneCls && !parts.includes(toneCls)) parts.push(toneCls);
  const extraClass = opts.extraClass?.trim() || "";
  if (extraClass) parts.push(extraClass);
  const cls = parts.join(" ");

  const icon = opts.icon?.trim() || "";
  let labelContent: TemplateResult | typeof nothing;
  if (typeof opts.label === "string") {
    const cleanLabel = opts.label.trim();
    labelContent = cleanLabel ? html`<span>${cleanLabel}</span>` : nothing;
  } else {
    labelContent = opts.label;
  }
  const inner = html`
    ${icon ? html`<ha-icon icon=${icon} aria-hidden="true"></ha-icon>` : nothing}
    ${labelContent}
    ${opts.trailing ?? nothing}
  `;

  const title = opts.title?.trim() || "";
  const entityId = opts.entityId?.trim() || "";
  if (entityId || opts.onClick) {
    const ariaLabel = opts.ariaLabel?.trim() || "";
    const handleClick = opts.onClick ?? (() => dispatchMoreInfo(host, entityId));
    return html`
      <button
        type="button"
        class=${cls}
        title=${title || nothing}
        aria-label=${ariaLabel || nothing}
        @click=${handleClick}
      >
        ${inner}
      </button>
    `;
  }
  return html`
    <span class=${cls} title=${title || nothing}>
      ${inner}
    </span>
  `;
}

export interface FanIconOptions {
  readonly icon: string;
  readonly spinDurationS: number | null;
  readonly paused?: boolean;
  readonly extraClass?: string | null;
}

/* 4-blade fan at 1.6s = 2.5 Hz blade-pass rate, keeping rotation safely under WCAG 2.3.1 (3 Hz). */
const _MIN_SAFE_FAN_SPIN_S = 1.6;

/**
 * Render a decorative fan `<ha-icon>` (`aria-hidden="true"`) with optional
 * quantized airflow-proportional spin paused when off-screen or tab-hidden.
 */
export function renderFanIcon(opts: FanIconOptions): TemplateResult {
  const spinning =
    typeof opts.spinDurationS === "number" &&
    Number.isFinite(opts.spinDurationS) &&
    opts.spinDurationS > 0;
  const safeDurationS = spinning ? Math.max(_MIN_SAFE_FAN_SPIN_S, opts.spinDurationS as number) : 0;
  const parts = ["mv-fan-rotor"];
  if (spinning) {
    parts.push("is-spinning");
    if (opts.paused) parts.push("is-paused");
  }
  const extraClass = opts.extraClass?.trim() || "";
  if (extraClass) parts.push(extraClass);
  return html`
    <ha-icon
      class=${parts.join(" ")}
      icon=${opts.icon}
      style=${spinning ? `--mv-fan-dur: ${safeDurationS}s;` : nothing}
      aria-hidden="true"
    ></ha-icon>
  `;
}

export interface ExternalLinkOptions {
  readonly href: string;
  readonly label: string;
  readonly newTabLabel?: string;
  readonly extraClass?: string;
}

function _normalizeSafeExternalUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || _EXT_URL_CONTROL_RE.test(raw)) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (
    (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
    !trimmed.slice(parsed.protocol.length).startsWith("//")
  ) {
    return null;
  }
  return trimmed;
}

/**
 * Render an accessible external link (`http://` or `https://` only) that opens
 * in a new tab with `rel="noopener noreferrer"` and a decorative icon.
 */
export function renderExternalLink(opts: ExternalLinkOptions): TemplateResult | typeof nothing {
  const safeHref = _normalizeSafeExternalUrl(opts.href);
  const trimmedLabel = typeof opts.label === "string" ? opts.label.trim() : "";
  if (!safeHref || !trimmedLabel) return nothing;
  const trimmedNewTabLabel = opts.newTabLabel?.trim() || "";
  const ariaLabel = trimmedNewTabLabel ? `${trimmedLabel} (${trimmedNewTabLabel})` : undefined;
  const extraClass = opts.extraClass?.trim() || "";
  const classes = extraClass ? `mv-ext-link ${extraClass}` : "mv-ext-link";
  return html`
    <a
      class=${classes}
      href=${safeHref}
      target="_blank"
      rel="noopener noreferrer"
      aria-label=${ariaLabel ?? nothing}
    ><span>${trimmedLabel}</span><ha-icon class="mv-ext-link-icon" icon="mdi:open-in-new" aria-hidden="true"></ha-icon></a>
  `;
}
