/**
 * Material 3 Collapsible Disclosure Panel Stylesheet.
 *
 * Keeps chevron rotation RTL-safe so expanded disclosures rotate downward or
 * flip vertically cleanly in both LTR and RTL writing directions.
 */

import { css } from "lit";

export const MV_DISCLOSURE_STYLES = /* @__PURE__ */ (() => css`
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
    --mdc-icon-size: 18px;
    color: var(--mv-subtle-muted);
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

  .mv-disclosure-chevron[icon="mdi:chevron-right"].is-open {
    transform: rotate(90deg);
  }

  .mv-disclosure-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px 12px 12px;
    border-block-start: 1px solid var(--mv-divider);
    background: var(--mv-surface-tonal);
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  @media (forced-colors: active) {
    .mv-disclosure {
      border: 1px solid CanvasText;
    }

    .mv-disclosure-body {
      border-block-start-color: CanvasText;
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
`)();
