/**
 * Shared Lit chrome templates for Meltem Modbus Lovelace cards
 * (loading skeleton, empty state, and error / post-load refresh banners).
 */

import { html, nothing, type TemplateResult } from "lit";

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
