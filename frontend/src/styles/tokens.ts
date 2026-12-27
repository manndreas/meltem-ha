/**
 * Shared Meltem Modbus Design-System Tokens & CSS Primitives.
 *
 * Aligns all Meltem Lit cards with Home Assistant's native theme variables
 * while adding semantic air-stream and HVAC colors (supply, extract, outdoor,
 * exhaust, heat recovery, intensive, CO₂, VOC) verified for WCAG 2.1 AA
 * contrast in Light & Dark themes.
 */

import { css } from "lit";

export const MV_TOKENS = css`
  :host {
    display: block;

    /* HA-native typography scale with readable >= 12px floor */
    --mv-font-xs: max(12px, var(--ha-font-size-s, 0.78rem));
    --mv-font-s: max(12.5px, var(--ha-font-size-s, 0.8125rem));
    --mv-font-m: var(--ha-font-size-m, 0.875rem);
    --mv-font-l: var(--ha-font-size-l, 1rem);
    --mv-card-title-size: var(--ha-font-size-l, 1rem);

    --mv-lh-tight: var(--ha-line-height-condensed, 1.28);
    --mv-lh-normal: var(--ha-line-height-normal, 1.45);

    /* Radii, surfaces & borders */
    --mv-radius-s: 6px;
    --mv-radius-m: 10px;
    --mv-radius-pill: 999px;

    --mv-divider: var(--divider-color, rgba(127, 127, 127, 0.24));
    --mv-border-strong: color-mix(
      in srgb,
      var(--mv-divider) 84%,
      var(--primary-text-color, #212121)
    );
    --mv-surface-card: var(--ha-card-background, var(--card-background-color, #fff));
    --mv-surface-subtle: color-mix(
      in srgb,
      var(--secondary-background-color, rgba(127, 127, 127, 0.08)) 50%,
      var(--mv-surface-card)
    );
    --mv-hover-bg: color-mix(in srgb, var(--primary-color, #03a9f4) 7%, transparent);
    /* WCAG 2.1 AA accent & muted tokens: darken bright HA accents on light cards, brighten on dark cards. */
    --mv-warn-accent: color-mix(
      in srgb,
      var(--warning-color, #ffa600) 64%,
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
    --mv-intensive-color: #ef6c00;
    --mv-co2-color: #8b5cf6;
    --mv-voc-color: #db2777;
    /* WCAG 2.1 AA graphical/icon mixes (>= 3.0:1 on both Light & Dark card and subtle surfaces). */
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

  /* Elevate active card above grid siblings so floating tooltips & menus never clip under neighbors. */
  :host(:hover),
  :host(:focus-within),
  :host(:has(mv-tooltip[data-open])) {
    position: relative;
    z-index: 20;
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
    border-radius: var(--mv-radius-s, 6px);
    border: 1px solid color-mix(in srgb, var(--mv-alert-color) 40%, transparent);
    border-inline-start: 3px solid var(--mv-alert-icon-color, var(--mv-alert-color));
    background: color-mix(in srgb, var(--mv-alert-color) 11%, transparent);
    color: var(--primary-text-color, #212121);
    font-size: var(--mv-font-s);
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

  /* Single 3px accent stripe hierarchy: suppress inner 3px bar when ha-card::before is active. */
  ha-card:is(.tone-blue, .tone-amber, .tone-red, .tone-grey):not(.is-chrome-state) .mv-alert-row {
    border-inline-start-width: 1px;
  }

  .mv-alert-row.sev-error {
    --mv-alert-color: var(--error-color, #e53935);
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
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .mv-alert-row-detail {
    font-size: var(--mv-font-xs);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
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
    padding: 14px 16px;
    color: var(--primary-text-color, #212121);
    background: var(--mv-surface-card);
  }

  .mv-live-region.is-empty {
    height: 0;
    overflow: hidden;
    pointer-events: none;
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
    color: var(--secondary-text-color, #727272);
    opacity: 0.78;
    flex-shrink: 0;
    transition:
      opacity var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  :host(:dir(rtl)) .mv-drill-icon[icon="mdi:chevron-right"] {
    transform: scaleX(-1);
  }

  .mv-card-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    min-height: 30px;
    margin-bottom: 10px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--mv-divider);
  }

  .mv-card-title {
    margin: 0;
    font-size: var(--mv-card-title-size, 1rem);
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
    border-radius: var(--mv-radius-s, 6px);
    background: var(--mv-surface-subtle);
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
    color: var(--secondary-text-color, #727272);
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
    border-radius: var(--mv-radius-s, 6px);
    background: color-mix(in srgb, var(--error-color, #e53935) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--error-color, #e53935) 40%, transparent);
    border-inline-start: 3px solid var(--error-color, #e53935);
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color, #212121);
  }

  ha-card:is(.tone-blue, .tone-amber, .tone-red, .tone-grey):not(.is-chrome-state) .mv-error-box {
    border-inline-start-width: 1px;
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
    color: var(--error-color, #e53935);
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
    padding: 6px 10px 4px;
    min-height: 30px;
    border-radius: var(--mv-radius-s, 6px);
    border: 1px solid var(--mv-border-strong);
    background: var(--mv-surface-card);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    cursor: pointer;
    flex-shrink: 0;
    --mdc-icon-size: 15px;
    transition:
      border-color var(--mv-dur-normal) var(--mv-ease-standard),
      background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-retry-btn ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 15px);
    height: var(--mdc-icon-size, 15px);
    line-height: 1;
    transform: translateY(-1px);
    flex-shrink: 0;
  }

  .mv-retry-btn:hover:not(:disabled) {
    border-color: var(--primary-color, #03a9f4);
    background: var(--mv-hover-bg);
    color: var(--primary-text-color, #212121);
  }

  .mv-retry-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-skel-box,
    .mv-pending-pulse,
    .mv-confirm-enter {
      animation: none;
    }
    .mv-drill-icon,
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
    padding: 7px 15px 5px;
    border-radius: var(--mv-radius-pill);
    border: 1px solid var(--mv-primary-fill);
    background: var(--mv-primary-fill);
    color: var(--text-primary-color, #fff);
    font-family: inherit;
    font-size: var(--mv-font-s);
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

  .mv-btn-primary ha-icon,
  .mv-btn-tonal ha-icon,
  .mv-btn-secondary ha-icon {
    transform: translateY(-1px);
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
    padding: 7px 14px 5px;
    border-radius: var(--mv-radius-pill);
    border: 1px solid color-mix(in srgb, var(--primary-color, #03a9f4) 48%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 12%, transparent);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.2;
    vertical-align: middle;
    cursor: pointer;
    --mdc-icon-size: 17px;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      border-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-btn-tonal ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-btn-tonal:hover:not(:disabled) {
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 20%, transparent);
    border-color: var(--primary-color, #03a9f4);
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
    padding: 6px 12px 4px;
    border-radius: var(--mv-radius-pill);
    border: 1px solid var(--mv-border-strong);
    background: var(--mv-surface-subtle);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    vertical-align: middle;
    cursor: pointer;
    --mdc-icon-size: 15px;
    transition:
      border-color var(--mv-dur-normal) var(--mv-ease-standard),
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  a.mv-btn-secondary {
    text-decoration: none;
  }

  /* Keep zero-specificity :where() so card-local active/danger modifiers preserve their colors on hover. */
  .mv-btn-secondary:hover:where(:not(:disabled)) {
    border-color: var(--primary-color, #03a9f4);
    background: var(--mv-hover-bg);
    color: var(--primary-text-color, #212121);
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
    border-radius: var(--mv-radius-m, 10px);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
    color: var(--primary-text-color, #212121);
    vertical-align: middle;
    cursor: pointer;
    flex-shrink: 0;
    --mdc-icon-size: 18px;
    transition:
      border-color var(--mv-dur-normal) var(--mv-ease-standard),
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-icon-btn:hover:where(:not(:disabled)) {
    border-color: var(--primary-color, #03a9f4);
    background: var(--mv-hover-bg);
    color: var(--primary-text-color, #212121);
  }

  .mv-btn-secondary.is-danger {
    border-color: color-mix(in srgb, var(--error-color, #e53935) 55%, transparent);
    background: color-mix(in srgb, var(--error-color, #e53935) 11%, transparent);
  }

  .mv-btn-secondary.is-danger:hover:where(:not(:disabled)) {
    border-color: var(--error-color, #e53935);
    background: color-mix(in srgb, var(--error-color, #e53935) 18%, transparent);
    color: var(--primary-text-color, #212121);
  }

  .mv-btn-primary:disabled,
  .mv-btn-tonal:disabled,
  .mv-btn-secondary:disabled,
  .mv-icon-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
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
    padding: 2px;
    border-radius: var(--mv-radius-m, 10px);
    background: var(--mv-surface-subtle);
    border: 1px solid var(--mv-divider);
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
    padding: 5px 10px 3px;
    border-radius: calc(var(--mv-radius-m, 10px) - 2px);
    border: 1px solid transparent;
    background: transparent;
    color: color-mix(
      in srgb,
      var(--primary-text-color, #212121) 74%,
      var(--secondary-text-color, #727272)
    );
    font-family: inherit;
    font-size: var(--mv-font-xs);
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
      border-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-seg-btn ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 15px);
    height: var(--mdc-icon-size, 15px);
    line-height: 1;
    transform: translateY(-1px);
    flex-shrink: 0;
  }

  /* Declared before active states at equal specificity so hovering active segments stays steady. */
  .mv-seg-btn:hover:where(:not(:disabled)) {
    color: var(--primary-text-color, #212121);
    background: var(--mv-hover-bg);
  }

  .mv-seg-btn.is-active,
  .mv-seg-btn[aria-selected="true"],
  .mv-seg-btn[aria-pressed="true"] {
    background: var(--mv-surface-card);
    color: var(--primary-text-color, #212121);
    border-color: var(--mv-divider);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  }

  .mv-seg-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-seg-btn {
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
    border: 1px solid color-mix(in srgb, var(--primary-color, #03a9f4) 42%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 10%, transparent);
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color, #212121);
    overflow-wrap: break-word;
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  .mv-confirm-bar.is-warn {
    border-color: color-mix(in srgb, var(--warning-color, #ffa600) 45%, transparent);
    background: color-mix(in srgb, var(--warning-color, #ffa600) 12%, transparent);
  }

  .mv-confirm-bar.is-danger {
    border-color: color-mix(in srgb, var(--error-color, #e53935) 42%, transparent);
    border-inline-start: 3px solid var(--error-color, #e53935);
    background: color-mix(in srgb, var(--error-color, #e53935) 10%, var(--mv-surface-card));
  }

  ha-card:is(.tone-blue, .tone-amber, .tone-red, .tone-grey):not(.is-chrome-state)
    .mv-confirm-bar.is-danger {
    border-inline-start-width: 1px;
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
    /* +1px top / -1px bottom optical offset counters Roboto's ~1px cap-to-baseline bias across 1x & 2x DPR. */
    padding: 4px 9px 2px;
    border-radius: var(--mv-radius-pill);
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    vertical-align: middle;
    color: var(--primary-text-color, #212121);
    background: var(--mv-surface-subtle);
    border: 1px solid var(--mv-divider);
    --mdc-icon-size: 14px;
    max-width: 100%;
  }

  .mv-chip.is-compact {
    min-height: 22px;
    padding: 3px 8px 1px;
  }

  .mv-chip.is-muted {
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .mv-chip-truncate {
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
    color: var(--secondary-text-color, #727272);
    transform: translateY(-1px);
    flex-shrink: 0;
  }

  :host(:dir(rtl)) .mv-chip .mv-drill-icon[icon="mdi:chevron-right"] {
    transform: translateY(-1px) scaleX(-1);
  }

  button.mv-chip {
    appearance: none;
    font-family: inherit;
    cursor: pointer;
    transition:
      border-color var(--mv-dur-normal) var(--mv-ease-standard),
      background-color var(--mv-dur-normal) var(--mv-ease-standard);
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
    border-color: var(--primary-color, #03a9f4);
    background: var(--mv-hover-bg);
  }

  .mv-chip.is-ok {
    background: color-mix(in srgb, var(--success-color, #10b981) 13%, transparent);
    border-color: color-mix(in srgb, var(--success-color, #10b981) 44%, transparent);
  }

  .mv-chip.is-ok ha-icon,
  .mv-chip.is-subtle ha-icon {
    color: var(--mv-recovery-accent);
  }

  .mv-chip.is-warn {
    background: color-mix(in srgb, var(--warning-color, #ffa600) 13%, transparent);
    border-color: color-mix(in srgb, var(--warning-color, #ffa600) 42%, transparent);
  }

  .mv-chip.is-warn ha-icon {
    color: var(--mv-warn-accent);
  }

  .mv-chip.is-error {
    background: color-mix(in srgb, var(--error-color, #e53935) 13%, transparent);
    border-color: color-mix(in srgb, var(--error-color, #e53935) 44%, transparent);
  }

  .mv-chip.is-error ha-icon {
    color: var(--error-color, #e53935);
  }

  .mv-chip.is-info {
    background: color-mix(in srgb, var(--info-color, #0288d1) 13%, transparent);
    border-color: color-mix(in srgb, var(--info-color, #0288d1) 44%, transparent);
  }

  .mv-chip.is-info ha-icon {
    color: var(--mv-supply-accent);
  }

  @media (prefers-reduced-motion: reduce) {
    button.mv-chip {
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
    padding: 8px 10px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-divider);
    background: var(--mv-kpi-bg, var(--mv-surface-subtle));
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    line-height: 1.25;
    text-align: start;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      border-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  button.mv-kpi-tile {
    cursor: pointer;
  }

  button.mv-kpi-tile:disabled {
    cursor: default;
  }

  /* Declared before .is-warn/.is-error at equal specificity so warning/error tiles keep their status colors on hover. */
  .mv-kpi-tile:hover:where(button:not(:disabled)) {
    background: var(--mv-hover-bg);
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 45%, transparent);
  }

  .mv-kpi-tile.is-warn {
    border-color: color-mix(in srgb, var(--warning-color, #ffa600) 48%, transparent);
    background: color-mix(in srgb, var(--warning-color, #ffa600) 10%, var(--mv-surface-subtle));
  }

  .mv-kpi-tile.is-error {
    border-color: color-mix(in srgb, var(--error-color, #e53935) 48%, transparent);
    background: color-mix(in srgb, var(--error-color, #e53935) 10%, var(--mv-surface-subtle));
  }

  .mv-kpi-val {
    font-size: var(--mv-font-m);
    font-weight: 700;
    line-height: 1.25;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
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
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    cursor: pointer;
    text-align: start;
    transition:
      border-color var(--mv-dur-normal) var(--mv-ease-standard),
      background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-disclosure-btn:hover:not(:disabled) {
    background: var(--mv-hover-bg);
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
    color: var(--secondary-text-color, #727272);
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

  /* Preserve the -1px optical Roboto icon nudge inside chips and shared buttons while rotated. */
  .mv-chip .mv-disclosure-chevron.is-open,
  .mv-btn-secondary .mv-disclosure-chevron.is-open,
  .mv-btn-tonal .mv-disclosure-chevron.is-open,
  .mv-btn-primary .mv-disclosure-chevron.is-open {
    transform: translateY(-1px) rotate(180deg);
  }

  .mv-disclosure-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px 12px 12px;
    border-top: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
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

export const MV_STATUS_TONE_STYLES = css`
  ha-card::before {
    content: "";
    display: none;
    position: absolute;
    inset-inline-start: 0;
    top: 9px;
    bottom: 9px;
    width: 3px;
    border-start-end-radius: 3px;
    border-end-end-radius: 3px;
    background: var(--mv-status-accent, var(--mv-divider));
    pointer-events: none;
  }

  ha-card.tone-blue:not(.is-chrome-state)::before,
  ha-card.tone-amber:not(.is-chrome-state)::before,
  ha-card.tone-red:not(.is-chrome-state)::before,
  ha-card.tone-grey:not(.is-chrome-state)::before {
    display: block;
  }

  ha-card.tone-blue {
    --mv-status-accent: var(--mv-supply-accent);
  }
  ha-card.tone-amber {
    --mv-status-accent: var(--mv-warn-accent);
  }
  ha-card.tone-red {
    --mv-status-accent: var(--error-color, #e53935);
  }
  ha-card.tone-grey {
    --mv-status-accent: var(--secondary-text-color, #727272);
  }
`;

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
    background: color-mix(in srgb, var(--mv-supply-color) 10%, transparent);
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
    font-size: var(--mv-font-s);
    font-weight: 700;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .mv-cross-banner-flow {
    font-size: var(--mv-font-xs);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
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
    font-size: var(--mv-font-xs);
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

  :host(:dir(rtl)) .mv-ext-link-icon {
    transform: scaleX(-1);
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-ext-link,
    .mv-ext-link-icon {
      transition: none;
    }
  }
`;
