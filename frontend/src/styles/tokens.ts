/**
 * Shared Meltem Modbus Design-System Tokens & CSS Primitives.
 *
 * Aligns all Meltem Lit cards with Home Assistant's native Material 3 theme
 * variables using tonal surface ramps derived via `color-mix()`, plus semantic
 * air-stream and HVAC accents (supply, extract, outdoor, exhaust, heat
 * recovery, intensive, CO₂, VOC) verified for WCAG 2.1 AA / WCAG 2.2 AA
 * contrast in Light & Dark themes.
 */

import { css } from "lit";

export const MV_TOKENS = css`
  :host {
    display: block;

    /* HA-native 1:1 typography scale with a >= 12px readability floor (HA xs=10px omitted) */
    --mv-font-s: max(12px, var(--ha-font-size-s, 0.75rem));
    --mv-font-m: var(--ha-font-size-m, 0.875rem);
    --mv-font-l: var(--ha-font-size-l, 1rem);
    --mv-font-xl: var(--ha-font-size-xl, 1.25rem);
    --mv-font-2xl: var(--ha-font-size-2xl, 1.5rem);
    --mv-font-kpi: var(--mv-font-xl);
    --mv-font-hero: var(--mv-font-2xl);
    --mv-card-title-size: calc(var(--ha-font-size-l, 1rem) + 2px);

    --mv-lh-tight: var(--ha-line-height-condensed, 1.28);
    --mv-lh-normal: var(--ha-line-height-normal, 1.45);

    /* Spacing, badge & elevation tokens */
    --mv-space-1: 4px;
    --mv-space-2: 8px;
    --mv-space-3: 12px;
    --mv-space-4: 16px;
    --mv-space-5: 20px;
    --mv-card-pad: 16px;
    --mv-badge-size: 36px;
    --mv-shadow-popover: 0 4px 16px rgba(0, 0, 0, 0.22);

    /* Material 3 radii aligned with HA public border-radius tokens */
    --mv-radius-s: var(--ha-border-radius-md, 8px);
    --mv-radius-m: var(--ha-border-radius-lg, 12px);
    --mv-radius-l: var(--ha-border-radius-xl, 16px);
    --mv-radius-card: var(--ha-card-border-radius, var(--ha-border-radius-lg, 12px));
    --mv-radius-pill: var(--ha-border-radius-pill, 9999px);

    /* Dividers, elevated HA-native overlays & form control borders */
    --mv-divider: var(--divider-color, rgba(127, 127, 127, 0.24));
    --mv-surface-overlay: var(--ha-dialog-surface-background, var(--mv-surface-card));
    --mv-border-overlay: var(--ha-card-border-color, var(--mv-divider));
    --mv-border-strong: color-mix(
      in srgb,
      var(--mv-divider) 84%,
      var(--primary-text-color, #212121)
    );
    /* WCAG 2.1 SC 1.4.11 >= 3.0:1 form control boundary (Light ~3.59:1, Dark ~4.68:1). */
    --mv-control-border: color-mix(
      in srgb,
      var(--primary-text-color, #212121) 54%,
      var(--mv-surface-card)
    );

    /* Theme-safe Material 3 tonal surface ramp derived from public HA variables */
    --mv-surface-card: var(--ha-card-background, var(--card-background-color, #fff));
    --mv-surface-tonal: color-mix(
      in srgb,
      var(--primary-text-color, #212121) 6%,
      var(--mv-surface-card)
    );
    --mv-surface-tonal-hover: color-mix(
      in srgb,
      var(--primary-text-color, #212121) 11%,
      var(--mv-surface-card)
    );
    --mv-surface-recessed: color-mix(
      in srgb,
      var(--primary-text-color, #212121) 9%,
      var(--mv-surface-card)
    );
    --mv-state-hover: color-mix(in srgb, var(--primary-text-color, #212121) 6%, transparent);
    --mv-state-pressed: color-mix(in srgb, var(--primary-text-color, #212121) 10%, transparent);
    --mv-active-fill: color-mix(
      in srgb,
      var(--primary-color, #03a9f4) 15%,
      var(--mv-surface-card)
    );
    --mv-active-fill-hover: color-mix(
      in srgb,
      var(--primary-color, #03a9f4) 22%,
      var(--mv-surface-card)
    );

    /* Backward-compatible surface & hover aliases */
    --mv-surface-subtle: var(--mv-surface-tonal);
    --mv-hover-bg: var(--mv-state-hover);

    /* HA fan theme hooks */
    --mv-fan-color: var(--state-fan-active-color, var(--primary-color, #03a9f4));
    --mv-fan-accent: color-mix(
      in srgb,
      var(--mv-fan-color) 68%,
      var(--primary-text-color, #212121)
    );
    --mv-fan-badge-bg: color-mix(in srgb, var(--mv-fan-color) 16%, var(--mv-surface-card));

    /* WCAG 2.1 AA accent & muted tokens: darken bright HA accents on light cards, brighten on dark cards. */
    --mv-warn-accent: color-mix(
      in srgb,
      var(--warning-color, #ffa600) 64%,
      var(--primary-text-color, #212121)
    );
    --mv-error-accent: color-mix(
      in srgb,
      var(--error-color, #e53935) 80%,
      var(--primary-text-color, #212121)
    );
    --mv-error-ink: color-mix(
      in srgb,
      var(--error-color, #e53935) 68%,
      var(--primary-text-color, #212121)
    );
    --mv-primary-accent: color-mix(
      in srgb,
      var(--primary-color, #03a9f4) 68%,
      var(--primary-text-color, #212121)
    );
    --mv-primary-ink: color-mix(
      in srgb,
      var(--primary-color, #03a9f4) 60%,
      var(--primary-text-color, #212121)
    );
    /* WCAG 2.1 SC 1.4.11 >= 3.0:1 focus ring in both Light (4.56:1) and Dark (7.81:1) themes. */
    --mv-focus-ring: 2px solid var(--mv-primary-accent);
    /* Primary filled CTA surface: >= 4.5:1 with white text AND >= 3.0:1 vs both Light and Dark card surfaces. */
    --mv-primary-fill: color-mix(in srgb, var(--primary-color, #03a9f4) 74%, #000);
    --mv-subtle-muted: color-mix(
      in srgb,
      var(--secondary-text-color, #727272) 70%,
      var(--primary-text-color, #212121)
    );

    /* Meltem semantic air-stream & HVAC accents */
    --mv-supply-color: var(--info-color, #0288d1);
    --mv-extract-color: #f57c00;
    --mv-outdoor-color: #26a69a;
    --mv-exhaust-color: #78909c;
    --mv-recovery-color: var(--success-color, #10b981);
    --mv-intensive-color: #e64a19;
    --mv-co2-color: #8b5cf6;
    --mv-voc-color: #db2777;

    /* Semantic tinted surface fills (14% semantic color into card surface) */
    --mv-tint-ok: color-mix(in srgb, var(--success-color, #10b981) 14%, var(--mv-surface-card));
    --mv-tint-info: color-mix(in srgb, var(--mv-supply-color, #0288d1) 14%, var(--mv-surface-card));
    --mv-tint-warn: color-mix(in srgb, var(--warning-color, #ffa600) 14%, var(--mv-surface-card));
    --mv-tint-error: color-mix(in srgb, var(--error-color, #e53935) 14%, var(--mv-surface-card));
    --mv-tint-intensive: color-mix(
      in srgb,
      var(--mv-intensive-color, #e64a19) 14%,
      var(--mv-surface-card)
    );

    /* WCAG 2.1 AA graphical/icon mixes (>= 3.0:1 on both Light & Dark card and tonal surfaces). */
    --mv-supply-accent: color-mix(
      in srgb,
      var(--mv-supply-color, #0288d1) 78%,
      var(--primary-text-color, #212121)
    );
    --mv-extract-accent: color-mix(
      in srgb,
      var(--mv-extract-color, #f57c00) 76%,
      var(--primary-text-color, #212121)
    );
    --mv-intensive-accent: color-mix(
      in srgb,
      var(--mv-intensive-color, #e64a19) 76%,
      var(--primary-text-color, #212121)
    );
    --mv-outdoor-accent: color-mix(
      in srgb,
      var(--mv-outdoor-color, #26a69a) 76%,
      var(--primary-text-color, #212121)
    );
    --mv-exhaust-accent: color-mix(
      in srgb,
      var(--mv-exhaust-color, #78909c) 78%,
      var(--primary-text-color, #212121)
    );
    --mv-recovery-accent: color-mix(
      in srgb,
      var(--mv-recovery-color, #10b981) 72%,
      var(--primary-text-color, #212121)
    );
    --mv-co2-accent: color-mix(
      in srgb,
      var(--mv-co2-color, #8b5cf6) 84%,
      var(--primary-text-color, #212121)
    );
    --mv-voc-accent: color-mix(
      in srgb,
      var(--mv-voc-color, #db2777) 82%,
      var(--primary-text-color, #212121)
    );

    /* Solid Material 3 slider fills: >= 3.09:1 vs --mv-surface-recessed AND >= 3.80:1 vs #fff pill indicator. */
    --mv-slider-fill-balanced: color-mix(in srgb, var(--primary-color, #03a9f4) 81%, #000);
    --mv-slider-fill-supply: color-mix(in srgb, var(--mv-supply-color, #0288d1) 84%, #000);
    --mv-slider-fill-extract: color-mix(in srgb, var(--mv-extract-color, #f57c00) 82%, #000);
    --mv-slider-fill-intensive: var(--mv-intensive-color, #e64a19);

    /* Shared motion durations & easing curves */
    --mv-dur-fast: 120ms;
    --mv-dur-normal: 160ms;
    --mv-dur-slow: 220ms;
    --mv-dur-enter: 180ms;
    --mv-ease-standard: cubic-bezier(0.2, 0, 0, 1);
    --mv-ease-out: cubic-bezier(0, 0, 0.2, 1);
  }

  @keyframes mv-panel-in {
    from {
      opacity: 0.25;
      transform: translateY(-4px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  /* Elevate active card above grid siblings so floating menus never clip under neighbors. */
  :host(:hover),
  :host(:focus-within) {
    position: relative;
    z-index: 20;
  }

  /* Centralized RTL mirroring for directional Material Design Icons. */
  :host(:dir(rtl))
    ha-icon:is(
      [icon="mdi:open-in-new"],
      [icon="mdi:arrow-right-circle-outline"],
      [icon="mdi:arrow-left-circle-outline"],
      [icon="mdi:chevron-right"]
    ) {
    transform: scaleX(-1);
  }

  :focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: 2px;
  }

  .mv-sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
  }

  @media (forced-colors: active) {
    :focus-visible {
      outline: 2px solid Highlight;
    }
  }
`;

export const MV_ALERT_STYLES = css`
  .mv-alert-stack {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  /* Keep persistent live-region stacks mounted while occupying 0px when empty. */
  .mv-alert-stack.is-empty {
    height: 0;
    overflow: hidden;
    margin-block-end: calc(-1 * var(--mv-stack-gap, 12px));
    pointer-events: none;
  }

  .mv-alert-row {
    box-sizing: border-box;
    --mv-alert-color: var(--info-color, #0288d1);
    display: flex;
    align-items: flex-start;
    flex-wrap: wrap;
    gap: 8px;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    border: 1px solid color-mix(in srgb, var(--mv-alert-color) 40%, transparent);
    border-inline-start: 3px solid var(--mv-alert-icon-color, var(--mv-alert-color));
    background: color-mix(in srgb, var(--mv-alert-color) 11%, transparent);
    color: var(--primary-text-color, #212121);
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
  }

  button.mv-alert-row {
    appearance: none;
    width: 100%;
    margin: 0;
    font-family: inherit;
    text-align: start;
    cursor: pointer;
    transition:
      border-color var(--mv-dur-normal) var(--mv-ease-standard),
      background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  button.mv-alert-row:hover:not(:disabled) {
    background: color-mix(in srgb, var(--mv-alert-color) 17%, transparent);
    border-block-color: color-mix(in srgb, var(--mv-alert-color) 65%, transparent);
    border-inline-end-color: color-mix(in srgb, var(--mv-alert-color) 65%, transparent);
  }

  button.mv-alert-row:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mv-alert-row.sev-error {
    --mv-alert-color: var(--error-color, #e53935);
    --mv-alert-icon-color: var(--mv-error-accent);
  }

  .mv-alert-row.sev-warning {
    --mv-alert-color: var(--warning-color, #ffa600);
    --mv-alert-icon-color: var(--mv-warn-accent);
  }

  .mv-alert-row.sev-info {
    --mv-alert-color: var(--info-color, #0288d1);
    --mv-alert-icon-color: var(--mv-supply-accent);
  }

  .mv-alert-row-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 17px;
    height: 17px;
    line-height: 1;
    --mdc-icon-size: 17px;
    color: var(--mv-alert-icon-color, var(--mv-alert-color));
    flex-shrink: 0;
    margin-top: 1px;
  }

  .mv-alert-row-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1 1 140px;
  }

  .mv-alert-row-title {
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .mv-alert-row-detail {
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  @media (forced-colors: active) {
    .mv-alert-row {
      border-color: CanvasText;
    }

    button.mv-alert-row {
      border-color: ButtonBorder;
    }

    button.mv-alert-row:disabled {
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    button.mv-alert-row {
      transition: none;
    }
  }
`;

export const MV_CARD_CHROME_STYLES = css`
  ha-card {
    display: block;
    box-sizing: border-box;
    container-type: inline-size;
    position: relative;
    overflow: visible;
    padding: var(--mv-card-pad, 16px);
    color: var(--primary-text-color, #212121);
    background: var(--mv-surface-card);
  }

  :host([data-mv-embedded]) ha-card {
    padding: 0;
    background: transparent;
    border: none;
    box-shadow: none;
    --ha-card-border-width: 0px;
    --ha-card-box-shadow: none;
  }

  .mv-live-region.is-empty {
    height: 0;
    overflow: hidden;
    pointer-events: none;
  }

  .mv-stack > .mv-live-region.is-empty:not(:only-child) {
    margin-block-end: calc(-1 * var(--mv-stack-gap, 12px));
  }

  .mv-stack {
    display: flex;
    flex-direction: column;
    gap: var(--mv-stack-gap, 12px);
  }

  .mv-drill-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 12px);
    height: var(--mdc-icon-size, 12px);
    --mdc-icon-size: 12px;
    line-height: 1;
    color: var(--mv-subtle-muted);
    opacity: 1;
    flex-shrink: 0;
    transition: color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-card-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    min-height: var(--mv-badge-size, 36px);
    margin-block-end: var(--mv-space-3, 12px);
    padding-block-end: 10px;
    border-block-end: 1px solid var(--mv-divider);
  }

  .mv-card-header-start {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    min-width: 0;
    flex: 1 1 auto;
  }

  /* Circular 36x36px tinted Material 3 icon badge */
  .mv-icon-badge {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mv-badge-size, 36px);
    height: var(--mv-badge-size, 36px);
    border-radius: 50%;
    flex-shrink: 0;
    background: var(--mv-active-fill);
    color: var(--mv-primary-accent);
    --mdc-icon-size: 20px;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-icon-badge ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 20px);
    height: var(--mdc-icon-size, 20px);
    line-height: 1;
    color: currentColor;
    flex-shrink: 0;
  }

  .mv-icon-badge.is-fan {
    background: var(--mv-fan-badge-bg);
    color: var(--mv-fan-accent);
  }

  .mv-icon-badge.is-ok {
    background: var(--mv-tint-ok);
    color: var(--mv-recovery-accent);
  }

  .mv-icon-badge.is-info {
    background: var(--mv-tint-info);
    color: var(--mv-supply-accent);
  }

  .mv-icon-badge.is-warn {
    background: var(--mv-tint-warn);
    color: var(--mv-warn-accent);
  }

  .mv-icon-badge.is-error {
    background: var(--mv-tint-error);
    color: var(--mv-error-accent);
  }

  .mv-icon-badge.is-intensive {
    background: var(--mv-tint-intensive);
    color: var(--mv-intensive-accent);
  }

  .mv-icon-badge.is-off {
    background: var(--mv-surface-tonal);
    color: var(--mv-subtle-muted);
  }

  .mv-card-title {
    margin: 0;
    font-size: var(--mv-card-title-size, 1.125rem);
    font-weight: 600;
    line-height: var(--mv-lh-tight, 1.28);
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px;
    color: var(--primary-text-color, #212121);
    min-width: 0;
    max-width: 100%;
    overflow-wrap: anywhere;
  }

  .mv-card-title ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    --mdc-icon-size: 20px;
    color: var(--mv-primary-accent);
    line-height: 1;
    flex-shrink: 0;
  }

  .mv-skeleton {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .mv-skel-box {
    height: 16px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-tonal);
    animation: mv-pulse 1.5s ease-in-out infinite;
  }

  @keyframes mv-pulse {
    0%,
    100% {
      opacity: 0.55;
    }
    50% {
      opacity: 1;
    }
  }

  .mv-pending-pulse {
    animation: mv-pulse 1.4s ease-in-out infinite;
  }

  .mv-pending-pulse.is-paused {
    animation-play-state: paused;
  }

  @keyframes mv-confirm-in {
    from {
      opacity: 0;
      transform: scale(0.94);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
  }

  .mv-confirm-enter {
    animation: mv-confirm-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  .mv-empty-state {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .mv-empty-state ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    --mdc-icon-size: 18px;
    line-height: 1;
    flex-shrink: 0;
  }

  .mv-error-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-tint-error);
    border: 1px solid color-mix(in srgb, var(--error-color, #e53935) 40%, transparent);
    border-inline-start: 3px solid var(--mv-error-accent);
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color, #212121);
  }

  .mv-error-msg {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    flex: 1 1 160px;
    overflow-wrap: anywhere;
  }

  .mv-error-msg ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    --mdc-icon-size: 18px;
    line-height: 1;
    color: var(--mv-error-accent);
    flex-shrink: 0;
  }

  .mv-retry-btn {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    margin: 0;
    padding: 5px 12px;
    min-height: 32px;
    border-radius: var(--mv-radius-pill);
    border: none;
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.2;
    cursor: pointer;
    flex-shrink: 0;
    --mdc-icon-size: 15px;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-retry-btn ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 15px);
    height: var(--mdc-icon-size, 15px);
    line-height: 1;
    flex-shrink: 0;
  }

  .mv-retry-btn:hover:not(:disabled) {
    background: var(--mv-surface-tonal-hover);
    color: var(--primary-text-color, #212121);
  }

  .mv-retry-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  @supports (text-box: trim-both cap alphabetic) {
    :where(.mv-retry-btn) > span:where(:not(.mv-sr-only):not(.mv-chip-truncate)) {
      text-box: trim-both cap alphabetic;
    }
  }

  @media (pointer: coarse) {
    .mv-retry-btn {
      min-height: 40px;
    }
  }

  @media (forced-colors: active) {
    ha-card {
      border: 1px solid CanvasText;
    }

    .mv-icon-badge,
    .mv-skel-box {
      border: 1px solid CanvasText;
    }

    .mv-error-box {
      border-color: CanvasText;
    }

    .mv-retry-btn {
      border: 1px solid ButtonBorder;
    }

    .mv-retry-btn:disabled {
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-skel-box,
    .mv-pending-pulse,
    .mv-confirm-enter {
      animation: none;
    }
    .mv-drill-icon,
    .mv-icon-badge,
    .mv-retry-btn {
      transition: none;
    }
  }
`;

export const MV_FAN_ICON_STYLES = css`
  @keyframes mv-fan-spin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }

  .mv-fan-rotor {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
    transform-origin: center;
  }

  .mv-fan-rotor.is-spinning {
    animation: mv-fan-spin var(--mv-fan-dur, 4.4s) linear infinite;
  }

  .mv-fan-rotor.is-spinning.is-paused {
    animation-play-state: paused;
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-fan-rotor.is-spinning {
      animation: none;
    }
  }
`;

export const MV_BUTTON_STYLES = css`
  .mv-btn-primary {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 36px;
    margin: 0;
    padding: 7px 16px;
    border-radius: var(--mv-radius-pill);
    border: none;
    background: var(--mv-primary-fill);
    color: var(--text-primary-color, #fff);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.2;
    vertical-align: middle;
    cursor: pointer;
    --mdc-icon-size: 17px;
    transition:
      filter var(--mv-dur-normal) var(--mv-ease-standard),
      opacity var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-btn-primary ha-icon,
  .mv-btn-tonal ha-icon,
  .mv-btn-secondary ha-icon,
  .mv-icon-btn ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 16px);
    height: var(--mdc-icon-size, 16px);
    line-height: 1;
    flex-shrink: 0;
  }

  .mv-btn-primary ha-icon {
    color: currentColor;
  }

  .mv-btn-primary:hover:not(:disabled) {
    filter: brightness(0.92);
  }

  .mv-btn-tonal {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 36px;
    margin: 0;
    padding: 7px 14px;
    border-radius: var(--mv-radius-pill);
    border: none;
    background: var(--mv-active-fill);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.2;
    vertical-align: middle;
    cursor: pointer;
    --mdc-icon-size: 17px;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-btn-tonal ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-btn-tonal:hover:not(:disabled) {
    background: var(--mv-active-fill-hover);
  }

  .mv-btn-tonal.is-active,
  .mv-btn-tonal[aria-pressed="true"] {
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-btn-secondary {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-height: 32px;
    margin: 0;
    padding: 6px 12px;
    border-radius: var(--mv-radius-pill);
    border: none;
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.2;
    vertical-align: middle;
    cursor: pointer;
    --mdc-icon-size: 15px;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  a.mv-btn-secondary {
    text-decoration: none;
  }

  /* Keep zero-specificity :where() so card-local active/danger modifiers preserve their colors on hover. */
  .mv-btn-secondary:hover:where(:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
    color: var(--primary-text-color, #212121);
  }

  .mv-btn-secondary.is-active,
  .mv-btn-secondary[aria-pressed="true"] {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-btn-secondary.is-active:hover:where(:not(:disabled)),
  .mv-btn-secondary[aria-pressed="true"]:hover:where(:not(:disabled)) {
    background: var(--mv-active-fill-hover);
  }

  .mv-icon-btn {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    width: 36px;
    height: 36px;
    margin: 0;
    padding: 0;
    border-radius: 50%;
    border: none;
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
    vertical-align: middle;
    cursor: pointer;
    flex-shrink: 0;
    --mdc-icon-size: 18px;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-icon-btn:hover:where(:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
    color: var(--primary-text-color, #212121);
  }

  .mv-icon-btn.is-active,
  .mv-icon-btn[aria-pressed="true"] {
    background: var(--mv-active-fill);
    color: var(--mv-primary-accent);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-icon-btn.is-active:hover:where(:not(:disabled)),
  .mv-icon-btn[aria-pressed="true"]:hover:where(:not(:disabled)) {
    background: var(--mv-active-fill-hover);
  }

  .mv-btn-secondary.is-danger {
    background: var(--mv-tint-error);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--error-color, #e53935) 55%, transparent);
  }

  .mv-btn-secondary.is-danger:hover:where(:not(:disabled)) {
    background: color-mix(in srgb, var(--error-color, #e53935) 20%, var(--mv-surface-card));
    color: var(--primary-text-color, #212121);
  }

  .mv-btn-primary:disabled,
  .mv-btn-tonal:disabled,
  .mv-btn-secondary:disabled,
  .mv-icon-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  @supports (text-box: trim-both cap alphabetic) {
    :where(.mv-btn-primary, .mv-btn-tonal, .mv-btn-secondary)
      > span:where(:not(.mv-sr-only):not(.mv-chip-truncate)) {
      text-box: trim-both cap alphabetic;
    }
  }

  @media (pointer: coarse) {
    .mv-btn-primary,
    .mv-btn-tonal,
    .mv-btn-secondary {
      min-height: 40px;
    }
    .mv-icon-btn {
      width: 40px;
      height: 40px;
    }
  }

  @media (forced-colors: active) {
    .mv-btn-primary,
    .mv-btn-tonal,
    .mv-btn-secondary,
    .mv-icon-btn {
      border: 1px solid ButtonBorder;
    }

    .mv-btn-primary {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
      box-shadow: none;
    }

    .mv-btn-primary ha-icon {
      color: HighlightText;
    }

    button.mv-btn-tonal.is-active,
    button.mv-btn-tonal[aria-pressed="true"],
    button.mv-btn-secondary.is-active,
    button.mv-btn-secondary[aria-pressed="true"],
    button.mv-icon-btn.is-active,
    button.mv-icon-btn[aria-pressed="true"] {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
      box-shadow: none;
    }

    button.mv-btn-tonal.is-active ha-icon,
    button.mv-btn-tonal[aria-pressed="true"] ha-icon,
    button.mv-btn-secondary.is-active ha-icon,
    button.mv-btn-secondary[aria-pressed="true"] ha-icon,
    button.mv-icon-btn.is-active ha-icon,
    button.mv-icon-btn[aria-pressed="true"] ha-icon {
      color: HighlightText;
    }

    .mv-btn-primary:disabled,
    button.mv-btn-tonal:disabled,
    button.mv-btn-secondary:disabled,
    button.mv-icon-btn:disabled,
    .mv-btn-tonal:disabled,
    .mv-btn-secondary:disabled,
    .mv-icon-btn:disabled {
      forced-color-adjust: auto;
      background: ButtonFace;
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }

    .mv-btn-primary:disabled ha-icon,
    button.mv-btn-tonal:disabled ha-icon,
    button.mv-btn-secondary:disabled ha-icon,
    button.mv-icon-btn:disabled ha-icon {
      color: GrayText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-btn-primary,
    .mv-btn-tonal,
    .mv-btn-secondary,
    .mv-icon-btn {
      transition: none;
    }
  }
`;

export const MV_SEGMENTED_STYLES = css`
  .mv-segmented {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 2px;
    padding: 3px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-recessed);
    border: none;
    max-width: 100%;
  }

  .mv-seg-btn {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-height: 30px;
    margin: 0;
    padding: 5px 11px;
    border-radius: var(--mv-radius-pill);
    border: none;
    background: transparent;
    color: var(--mv-subtle-muted);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    vertical-align: middle;
    max-width: 100%;
    cursor: pointer;
    --mdc-icon-size: 15px;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-seg-btn ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 15px);
    height: var(--mdc-icon-size, 15px);
    line-height: 1;
    flex-shrink: 0;
  }

  /* Declared before active states at equal specificity so hovering active segments stays steady. */
  .mv-seg-btn:hover:where(:not(:disabled)) {
    color: var(--primary-text-color, #212121);
    background: var(--mv-state-hover);
  }

  /* Material 3 active segment: tonal fill + >= 3.0:1 inset accent ring for WCAG 1.4.11 in Light & Dark. */
  .mv-seg-btn.is-active,
  .mv-seg-btn[aria-selected="true"],
  .mv-seg-btn[aria-pressed="true"] {
    background: var(--mv-active-fill);
    color: var(--primary-text-color, #212121);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-seg-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  @supports (text-box: trim-both cap alphabetic) {
    :where(.mv-seg-btn) > span:where(:not(.mv-sr-only):not(.mv-chip-truncate)) {
      text-box: trim-both cap alphabetic;
    }
  }

  @media (pointer: coarse) {
    .mv-seg-btn {
      min-height: 40px;
    }
  }

  @media (forced-colors: active) {
    .mv-segmented {
      border: 1px solid CanvasText;
    }

    .mv-seg-btn {
      border: 1px solid transparent;
    }

    button.mv-seg-btn.is-active,
    button.mv-seg-btn[aria-selected="true"],
    button.mv-seg-btn[aria-pressed="true"] {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
      box-shadow: none;
    }

    button.mv-seg-btn.is-active ha-icon,
    button.mv-seg-btn[aria-selected="true"] ha-icon,
    button.mv-seg-btn[aria-pressed="true"] ha-icon {
      color: HighlightText;
    }

    button.mv-seg-btn:disabled,
    .mv-seg-btn:disabled {
      forced-color-adjust: auto;
      background: ButtonFace;
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }

    button.mv-seg-btn:disabled ha-icon {
      color: GrayText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-seg-btn {
      transition: none;
    }
  }
`;

export const MV_SELECT_STYLES = css`
  .mv-select {
    appearance: none;
    -webkit-appearance: none;
    box-sizing: border-box;
    min-height: 40px;
    height: 40px;
    padding-block: 0;
    padding-inline: 12px 36px;
    border-radius: var(--mv-radius-m, 10px);
    /* WCAG 2.1 SC 1.4.11 >= 3.0:1 control boundary against Light & Dark card/tonal surfaces. */
    border: 1px solid
      var(
        --mv-control-border,
        color-mix(in srgb, var(--primary-text-color, #212121) 54%, var(--mv-surface-card, #fff))
      );
    background-color: var(--mv-surface-tonal, rgba(127, 127, 127, 0.08));
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2378828e' stroke-width='2.25' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: right 11px center;
    background-size: 16px 16px;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m, 0.875rem);
    font-weight: 500;
    line-height: 1.25;
    cursor: pointer;
    transition:
      border-color var(--mv-dur-normal, 160ms) var(--mv-ease-standard, cubic-bezier(0.2, 0, 0, 1)),
      background-color var(--mv-dur-normal, 160ms)
        var(--mv-ease-standard, cubic-bezier(0.2, 0, 0, 1));
  }

  .mv-select option {
    background-color: var(--mv-surface-card, #fff);
    color: var(--primary-text-color, #212121);
  }

  .mv-select:dir(rtl),
  :host(:dir(rtl)) .mv-select {
    background-position: left 11px center;
  }

  .mv-select:hover:not(:disabled) {
    border-color: var(--mv-primary-accent, #0277bd);
    background-color: var(--mv-surface-tonal-hover, rgba(127, 127, 127, 0.12));
  }

  .mv-select:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  @media (forced-colors: active) {
    select.mv-select {
      appearance: auto;
      -webkit-appearance: auto;
      background-image: none;
      padding-inline-end: 10px;
      border: 1px solid ButtonBorder;
      background-color: Field;
      color: FieldText;
    }

    select.mv-select:disabled {
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-select {
      transition: none;
    }
  }
`;

export const MV_DIVIDER_LIST_STYLES = css`
  .mv-divider-list {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
  }

  .mv-divider-item {
    box-sizing: border-box;
    min-width: 0;
    padding: 10px 0;
    border-top: 1px solid var(--mv-divider);
    background: transparent;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-divider-item:first-child {
    border-top: none;
    padding-top: 4px;
  }

  .mv-divider-item.is-warn,
  .mv-divider-item.is-error {
    padding-top: 10px;
    padding-inline: 8px;
    margin-inline: -8px;
    border-radius: var(--mv-radius-s);
  }

  .mv-divider-item.is-warn {
    background: var(--mv-tint-warn);
  }

  .mv-divider-item.is-error {
    background: var(--mv-tint-error);
  }

  @media (forced-colors: active) {
    .mv-divider-item {
      border-top-color: CanvasText;
    }

    .mv-divider-item.is-warn,
    .mv-divider-item.is-error {
      border: 1px solid CanvasText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-divider-item {
      transition: none;
    }
  }
`;

export const MV_CONFIRM_BAR_STYLES = css`
  .mv-confirm-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 10px;
    min-width: 0;
    padding: 9px 11px;
    border-radius: var(--mv-radius-m);
    border: none;
    background: var(--mv-active-fill);
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color, #212121);
    overflow-wrap: break-word;
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  .mv-confirm-bar.is-warn {
    background: var(--mv-tint-warn);
  }

  .mv-confirm-bar.is-danger {
    border-inline-start: 3px solid var(--mv-error-accent);
    background: var(--mv-tint-error);
  }

  .mv-confirm-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    max-width: 100%;
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  /* Lift tonal buttons off the blue confirm bar so their pill outline stays distinct in Light & Dark. */
  .mv-confirm-bar .mv-btn-tonal {
    background: var(--mv-surface-card);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-confirm-bar .mv-btn-tonal:hover:where(:not(:disabled)) {
    background: var(--mv-active-fill-hover);
  }

  @media (forced-colors: active) {
    .mv-confirm-bar {
      border: 1px solid CanvasText;
    }

    .mv-confirm-bar .mv-btn-tonal {
      border: 1px solid ButtonBorder;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-confirm-bar {
      animation: none;
    }
  }
`;

export const MV_CHIP_STYLES = css`
  .mv-chip {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-height: 26px;
    margin: 0;
    padding: 4px 10px;
    border-radius: var(--mv-radius-pill);
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    vertical-align: middle;
    color: var(--primary-text-color, #212121);
    background: var(--mv-surface-tonal);
    border: none;
    --mdc-icon-size: 14px;
    max-width: 100%;
  }

  .mv-chip.is-compact {
    min-height: 22px;
    padding: 2px 8px;
  }

  .mv-chip.is-muted {
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .mv-chip-truncate {
    display: block;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-chip ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 14px);
    height: var(--mdc-icon-size, 14px);
    line-height: 1;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  button.mv-chip {
    appearance: none;
    min-width: 24px;
    font-family: inherit;
    cursor: pointer;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard);
  }

  button.mv-chip:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  /* WCAG 2.5.8 >= 24px interactive target floor for clickable compact chips. */
  button.mv-chip.is-compact {
    min-height: 24px;
  }

  /* Declared before semantic modifiers at equal specificity so toned chips keep their status colors on hover. */
  .mv-chip:hover:where(button:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
  }

  .mv-chip.is-active {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-chip.is-active ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-chip.is-active:hover:where(button:not(:disabled)) {
    background: var(--mv-active-fill-hover);
  }

  .mv-chip.is-ok {
    background: var(--mv-tint-ok);
  }

  .mv-chip.is-ok ha-icon,
  .mv-chip.is-subtle ha-icon {
    color: var(--mv-recovery-accent);
  }

  .mv-chip.is-warn {
    background: var(--mv-tint-warn);
  }

  .mv-chip.is-warn ha-icon {
    color: var(--mv-warn-accent);
  }

  .mv-chip.is-error {
    background: var(--mv-tint-error);
  }

  .mv-chip.is-error ha-icon {
    color: var(--mv-error-accent);
  }

  .mv-chip.is-info {
    background: var(--mv-tint-info);
  }

  .mv-chip.is-info ha-icon {
    color: var(--mv-supply-accent);
  }

  .mv-chip.is-intensive {
    background: var(--mv-tint-intensive);
  }

  .mv-chip.is-intensive ha-icon {
    color: var(--mv-intensive-accent);
  }

  .mv-chip.has-tip {
    gap: 4px;
    padding-block: 1px;
    padding-inline: 10px 5px;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-chip.has-tip.is-compact {
    gap: 3px;
    padding-block: 0;
    padding-inline: 8px 4px;
  }

  .mv-chip.has-tip.is-interactive {
    gap: 0;
    padding-block: 0;
    padding-inline: 0 5px;
  }

  .mv-chip.has-tip.is-compact.is-interactive {
    padding-inline: 0 4px;
  }

  .mv-chip-main {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 24px;
    min-height: 26px;
    margin: 0;
    padding-block: 4px;
    padding-inline: 10px 4px;
    border: none;
    border-radius: var(--mv-radius-pill);
    background: transparent;
    color: inherit;
    font: inherit;
    line-height: inherit;
    cursor: pointer;
  }

  .mv-chip.is-compact .mv-chip-main {
    min-height: 24px;
    padding-block: 2px;
    padding-inline: 8px 3px;
  }

  .mv-chip-main:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mv-chip-tip {
    flex-shrink: 0;
    --mv-tip-size: 17px;
    --mv-tip-border: color-mix(in srgb, var(--primary-text-color, #212121) 52%, transparent);
    --mv-tip-bg: color-mix(in srgb, var(--primary-text-color, #212121) 6%, transparent);
    --mv-tip-color: var(--primary-text-color, #212121);
  }

  /* Unified whole-pill hover background (including area around embedded ? tooltip). */
  .mv-chip.has-tip.is-interactive:hover:not(:has(.mv-chip-main:disabled)) {
    background: var(--mv-surface-tonal-hover);
  }

  .mv-chip.has-tip.is-interactive.is-active:hover:not(:has(.mv-chip-main:disabled)) {
    background: var(--mv-active-fill-hover);
  }

  .mv-chip.has-tip.is-interactive.is-ok:hover:not(:has(.mv-chip-main:disabled)) {
    background: color-mix(in srgb, var(--success-color, #10b981) 22%, var(--mv-surface-card));
  }

  .mv-chip.has-tip.is-interactive.is-warn:hover:not(:has(.mv-chip-main:disabled)) {
    background: color-mix(in srgb, var(--warning-color, #ffa600) 22%, var(--mv-surface-card));
  }

  .mv-chip.has-tip.is-interactive.is-error:hover:not(:has(.mv-chip-main:disabled)) {
    background: color-mix(in srgb, var(--error-color, #e53935) 22%, var(--mv-surface-card));
  }

  .mv-chip.has-tip.is-interactive.is-info:hover:not(:has(.mv-chip-main:disabled)) {
    background: color-mix(in srgb, var(--mv-supply-color, #0288d1) 22%, var(--mv-surface-card));
  }

  .mv-chip.has-tip.is-interactive.is-intensive:hover:not(:has(.mv-chip-main:disabled)) {
    background: color-mix(in srgb, var(--mv-intensive-color, #e64a19) 22%, var(--mv-surface-card));
  }

  @supports (text-box: trim-both cap alphabetic) {
    :where(.mv-chip, .mv-chip-main) > span:where(:not(.mv-sr-only):not(.mv-chip-truncate)) {
      text-box: trim-both cap alphabetic;
    }
  }

  @media (forced-colors: active) {
    .mv-chip {
      border: 1px solid CanvasText;
    }

    button.mv-chip,
    .mv-chip.has-tip.is-interactive {
      border-color: ButtonBorder;
    }

    .mv-chip.is-active {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
      box-shadow: none;
    }

    .mv-chip.is-active ha-icon {
      color: HighlightText;
    }

    button.mv-chip:disabled,
    .mv-chip-main:disabled {
      forced-color-adjust: auto;
      background: ButtonFace;
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }

    button.mv-chip:disabled ha-icon,
    .mv-chip-main:disabled ha-icon {
      color: GrayText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    button.mv-chip,
    .mv-chip.has-tip {
      transition: none;
    }
  }
`;

export const MV_MENU_STYLES = css`
  .mv-menu-anchor {
    position: relative;
    display: inline-flex;
    align-items: center;
  }

  .mv-menu-panel {
    box-sizing: border-box;
    position: absolute;
    top: calc(100% + 6px);
    inset-inline-end: 0;
    z-index: 40;
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: max-content;
    min-width: max(220px, 100%);
    max-width: min(320px, calc(100vw - 24px));
    padding: 6px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-border-overlay);
    background: var(--mv-surface-overlay);
    color: var(--primary-text-color, #212121);
    box-shadow: var(--mv-shadow-popover);
    animation: mv-panel-in var(--mv-dur-fast) var(--mv-ease-out) backwards;
  }

  .mv-menu-panel.is-align-start {
    inset-inline-start: 0;
    inset-inline-end: auto;
  }

  .mv-menu-item {
    appearance: none;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-height: 36px;
    margin: 0;
    padding: 7px 10px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 500;
    line-height: var(--mv-lh-tight);
    text-align: start;
    text-decoration: none;
    cursor: pointer;
    --mdc-icon-size: 18px;
    transition:
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .mv-menu-item ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 18px);
    height: var(--mdc-icon-size, 18px);
    line-height: 1;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .mv-menu-item:hover:not(:disabled):not([aria-disabled="true"]) {
    background: var(--mv-surface-tonal);
  }

  .mv-menu-item:active:not(:disabled):not([aria-disabled="true"]) {
    background: var(--mv-surface-tonal-hover);
  }

  .mv-menu-item:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: -2px;
  }

  .mv-menu-item.is-active,
  .mv-menu-item[aria-checked="true"] {
    background: var(--mv-active-fill);
    color: var(--primary-text-color, #212121);
    font-weight: 600;
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-menu-item.is-active ha-icon,
  .mv-menu-item[aria-checked="true"] ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-menu-item.is-active:hover:not(:disabled):not([aria-disabled="true"]),
  .mv-menu-item[aria-checked="true"]:hover:not(:disabled):not([aria-disabled="true"]) {
    background: var(--mv-active-fill-hover);
  }

  .mv-menu-item.is-danger {
    color: var(--mv-error-ink);
  }

  .mv-menu-item.is-danger ha-icon {
    color: var(--mv-error-ink);
  }

  .mv-menu-item.is-danger:hover:not(:disabled):not([aria-disabled="true"]) {
    background: var(--mv-tint-error);
  }

  .mv-menu-item.is-danger:active:not(:disabled):not([aria-disabled="true"]) {
    background: color-mix(in srgb, var(--error-color, #e53935) 20%, var(--mv-surface-card));
  }

  .mv-menu-item:disabled,
  .mv-menu-item[aria-disabled="true"] {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mv-menu-item-meta {
    margin-inline-start: auto;
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .mv-menu-divider {
    height: 1px;
    border: 0;
    margin: 4px 6px;
    background: var(--mv-divider);
  }

  .mv-menu-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 10px;
    border-top: 1px solid var(--mv-divider);
    margin-top: 2px;
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
  }

  @supports (text-box: trim-both cap alphabetic) {
    :where(.mv-menu-item) > span:where(:not(.mv-sr-only):not(.mv-chip-truncate)) {
      text-box: trim-both cap alphabetic;
    }
  }

  @media (pointer: coarse) {
    .mv-menu-item {
      min-height: 44px;
    }
  }

  @media (forced-colors: active) {
    .mv-menu-panel {
      border-color: CanvasText;
    }

    .mv-menu-item.is-active,
    .mv-menu-item[aria-checked="true"] {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border: 1px solid Highlight;
      box-shadow: none;
    }

    .mv-menu-item.is-active ha-icon,
    .mv-menu-item[aria-checked="true"] ha-icon,
    .mv-menu-item.is-active .mv-menu-item-meta,
    .mv-menu-item[aria-checked="true"] .mv-menu-item-meta {
      color: HighlightText;
    }

    .mv-menu-item:disabled,
    .mv-menu-item[aria-disabled="true"] {
      forced-color-adjust: auto;
      background: Canvas;
      color: GrayText;
      opacity: 1;
    }

    .mv-menu-item:disabled ha-icon,
    .mv-menu-item[aria-disabled="true"] ha-icon,
    .mv-menu-item:disabled .mv-menu-item-meta,
    .mv-menu-item[aria-disabled="true"] .mv-menu-item-meta {
      color: GrayText;
    }

    .mv-menu-divider {
      background: CanvasText;
    }

    .mv-menu-footer {
      border-top-color: CanvasText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-menu-panel {
      animation: none;
    }
    .mv-menu-item {
      transition: none;
    }
  }
`;

export const MV_KPI_TILE_STYLES = css`
  .mv-kpi-grid {
    display: grid;
    grid-template-columns: repeat(var(--mv-kpi-cols, 2), minmax(0, 1fr));
    gap: 8px;
  }

  .mv-kpi-tile {
    appearance: none;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    align-items: stretch;
    gap: 3px;
    min-width: 0;
    margin: 0;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    border: none;
    background: var(--mv-kpi-bg, var(--mv-surface-tonal));
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-s);
    line-height: 1.25;
    text-align: start;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  button.mv-kpi-tile {
    cursor: pointer;
  }

  button.mv-kpi-tile:disabled {
    cursor: default;
  }

  /* Declared before .is-warn/.is-error at equal specificity so warning/error tiles keep their status colors on hover. */
  .mv-kpi-tile:hover:where(button:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
  }

  .mv-kpi-tile.is-warn {
    background: var(--mv-tint-warn);
  }

  .mv-kpi-tile.is-error {
    background: var(--mv-tint-error);
  }

  .mv-kpi-val {
    font-size: var(--mv-font-l);
    font-weight: 700;
    line-height: 1.25;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
  }

  @media (forced-colors: active) {
    .mv-kpi-tile {
      border: 1px solid CanvasText;
    }

    button.mv-kpi-tile {
      border-color: ButtonBorder;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-kpi-tile {
      transition: none;
    }
  }
`;

export const MV_BORDERED_LIST_STYLES = css`
  .mv-bordered-list {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--mv-divider);
    border-radius: var(--mv-radius-m);
    overflow: hidden;
  }

  .mv-bordered-row {
    border-bottom: 1px solid var(--mv-divider);
  }

  .mv-bordered-row:last-child {
    border-bottom: none;
  }

  @media (forced-colors: active) {
    .mv-bordered-list,
    .mv-bordered-row {
      border-color: CanvasText;
    }
  }
`;

export const MV_DISCLOSURE_STYLES = css`
  .mv-disclosure {
    border: 1px solid var(--mv-divider);
    border-radius: var(--mv-radius-m);
    overflow: hidden;
  }

  .mv-disclosure-btn {
    appearance: none;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    margin: 0;
    padding: 10px 12px;
    border: none;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    cursor: pointer;
    text-align: start;
    transition:
      border-color var(--mv-dur-normal) var(--mv-ease-standard),
      background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-disclosure-btn:hover:not(:disabled) {
    background: var(--mv-state-hover);
  }

  .mv-disclosure-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mv-disclosure-btn:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: -2px;
  }

  .mv-disclosure-left {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    overflow-wrap: break-word;
  }

  .mv-disclosure-left > ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    --mdc-icon-size: 18px;
    line-height: 1;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .mv-disclosure-right {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  .mv-disclosure-chevron {
    transition: transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-disclosure-chevron.is-open {
    transform: rotate(180deg);
  }

  .mv-disclosure-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px 12px 12px;
    border-top: 1px solid var(--mv-divider);
    background: var(--mv-surface-tonal);
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  @media (forced-colors: active) {
    .mv-disclosure {
      border: 1px solid CanvasText;
    }

    .mv-disclosure-body {
      border-top-color: CanvasText;
    }

    .mv-disclosure-btn:disabled {
      color: GrayText;
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-disclosure-btn,
    .mv-disclosure-chevron {
      transition: none;
    }

    .mv-disclosure-body {
      animation: none;
    }
  }
`;

/**
 * Preserved no-op export for card stylesheets: Material 3 cards convey state
 * via circular tinted header icon badges rather than an outer 3px card stripe,
 * while `.mv-alert-row` banners retain their 3px `border-inline-start` accent.
 */
export const MV_STATUS_TONE_STYLES = css``;

export const MV_CROSS_BANNER_STYLES = css`
  .mv-cross-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 10px;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    border: 1px solid color-mix(in srgb, var(--mv-supply-color) 42%, transparent);
    background: var(--mv-tint-info);
    color: var(--primary-text-color, #212121);
  }

  .mv-cross-banner-info {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    min-width: 0;
    flex: 1 1 200px;
  }

  .mv-cross-banner-info ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 19px;
    height: 19px;
    --mdc-icon-size: 19px;
    line-height: 1;
    color: var(--mv-supply-accent);
    flex-shrink: 0;
    margin-top: 1px;
  }

  .mv-cross-banner-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .mv-cross-banner-title {
    font-size: var(--mv-font-m);
    font-weight: 700;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .mv-cross-banner-flow {
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  /* Lift tonal buttons off the tinted banner so their pill silhouette stays >= 3:1 in Light & Dark. */
  .mv-cross-banner .mv-btn-tonal {
    background: var(--mv-surface-card);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-cross-banner .mv-btn-tonal:hover:where(:not(:disabled)) {
    background: var(--mv-active-fill-hover);
  }

  @media (forced-colors: active) {
    .mv-cross-banner {
      border: 1px solid CanvasText;
    }

    .mv-cross-banner .mv-btn-tonal {
      border: 1px solid ButtonBorder;
    }
  }
`;

export const MV_EXTERNAL_LINK_STYLES = css`
  .mv-ext-link {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    min-width: 24px;
    min-height: 24px;
    max-width: 100%;
    padding: 2px 3px;
    border-radius: var(--mv-radius-s);
    color: inherit;
    font-size: var(--mv-font-s);
    line-height: 1.25;
    white-space: nowrap;
    text-decoration: underline dotted;
    text-underline-offset: 2px;
    transition: color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .mv-ext-link > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mv-ext-link:hover,
  .mv-ext-link:focus-visible {
    color: var(--mv-primary-ink);
    text-decoration: underline solid;
  }

  .mv-ext-link:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: 1px;
  }

  .mv-ext-link-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 12px;
    height: 12px;
    --mdc-icon-size: 12px;
    line-height: 1;
    color: currentColor;
    opacity: 0.82;
    flex-shrink: 0;
    transition:
      opacity var(--mv-dur-fast) var(--mv-ease-standard),
      color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .mv-ext-link:hover .mv-ext-link-icon,
  .mv-ext-link:focus-visible .mv-ext-link-icon {
    color: var(--mv-primary-accent);
    opacity: 1;
  }

  @media (forced-colors: active) {
    .mv-ext-link {
      color: LinkText;
    }

    .mv-ext-link-icon {
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-ext-link,
    .mv-ext-link-icon {
      transition: none;
    }
  }
`;

export const MV_COUPLING_BRACKET_STYLES = css`
  .mv-coupling-bracket {
    appearance: none;
    position: relative;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    align-self: stretch;
    width: 28px;
    min-width: 24px;
    min-height: 66px;
    margin: 0;
    padding: 0;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--mv-subtle-muted);
    cursor: pointer;
    flex-shrink: 0;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      opacity var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-coupling-bracket:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mv-coupling-bracket.is-locked {
    opacity: 0.65;
    cursor: not-allowed;
  }

  .mv-coupling-bracket:hover:where(:not(:disabled):not(.is-locked)) {
    background: var(--mv-state-hover);
  }

  .mv-coupling-bracket-svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    overflow: visible;
  }

  :host(:dir(rtl)) .mv-coupling-bracket-svg {
    transform: scaleX(-1);
  }

  .mv-coupling-arm {
    fill: none;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition:
      stroke var(--mv-dur-normal) var(--mv-ease-standard),
      opacity var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-coupling-arm.is-linked {
    stroke: var(--mv-primary-accent);
  }

  .mv-coupling-arm.is-supply {
    stroke: var(--mv-supply-accent);
    stroke-opacity: 0.72;
    stroke-width: 1.8;
    stroke-dasharray: 2.5 2.5;
  }

  .mv-coupling-arm.is-extract {
    stroke: var(--mv-extract-accent);
    stroke-opacity: 0.72;
    stroke-width: 1.8;
    stroke-dasharray: 2.5 2.5;
  }

  .mv-coupling-bracket-node {
    position: relative;
    z-index: 1;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border-radius: var(--mv-radius-pill);
    border: 1.5px solid var(--mv-control-border);
    background: var(--mv-surface-tonal);
    color: var(--mv-subtle-muted);
    --mdc-icon-size: 14px;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      border-color var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard),
      transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-coupling-bracket-node ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 14px);
    height: var(--mdc-icon-size, 14px);
    line-height: 1;
  }

  .mv-coupling-bracket.is-linked .mv-coupling-bracket-node {
    background: var(--mv-active-fill);
    border-color: var(--mv-primary-accent);
    color: var(--mv-primary-accent);
  }

  .mv-coupling-bracket:hover:where(:not(:disabled):not(.is-locked)) .mv-coupling-bracket-node {
    background: var(--mv-surface-tonal-hover);
    border-color: var(--mv-primary-accent);
    color: var(--primary-text-color, #212121);
    transform: scale(1.06);
  }

  .mv-coupling-bracket.is-linked:hover:where(:not(:disabled):not(.is-locked))
    .mv-coupling-bracket-node {
    background: var(--mv-active-fill-hover);
    color: var(--mv-primary-accent);
  }

  @media (pointer: coarse) {
    .mv-coupling-bracket {
      width: 34px;
      min-height: 80px;
    }

    .mv-coupling-bracket-node {
      width: 28px;
      height: 28px;
      --mdc-icon-size: 16px;
    }
  }

  @media (forced-colors: active) {
    .mv-coupling-arm {
      stroke: CanvasText;
      stroke-opacity: 1;
    }

    .mv-coupling-arm.is-linked {
      stroke: Highlight;
    }

    .mv-coupling-bracket-node {
      border-color: ButtonBorder;
      background: ButtonFace;
      color: ButtonText;
    }

    .mv-coupling-bracket.is-linked .mv-coupling-bracket-node {
      forced-color-adjust: none;
      background: Highlight;
      border-color: Highlight;
      color: HighlightText;
      box-shadow: none;
    }

    .mv-coupling-bracket:disabled,
    .mv-coupling-bracket.is-locked {
      opacity: 1;
    }

    .mv-coupling-bracket:disabled .mv-coupling-bracket-node,
    .mv-coupling-bracket.is-locked .mv-coupling-bracket-node {
      forced-color-adjust: auto;
      background: ButtonFace;
      border-color: GrayText;
      color: GrayText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-coupling-bracket,
    .mv-coupling-arm,
    .mv-coupling-bracket-node {
      transition: none;
    }

    .mv-coupling-bracket:hover:where(:not(:disabled):not(.is-locked)) .mv-coupling-bracket-node {
      transform: none;
    }
  }
`;
