/**
 * Material 3 Dropdown Menu & Top-Layer Popover Panel Stylesheet.
 *
 * Supports both anchored `position: absolute` menus (with flip/clamp attributes)
 * and top-layer `[popover].mv-menu-panel` overlays positioned either via
 * `PopoutPositionController` inline fixed coordinates or opt-in CSS Anchor
 * Positioning behind `@supports (position-area: block-end)`.
 */

import { css } from "lit";

export const MV_MENU_STYLES = /* @__PURE__ */ (() => css`
  .mv-menu-anchor {
    position: relative;
    display: inline-flex;
    align-items: center;
  }

  .mv-menu-panel {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: max-content;
    min-width: max(220px, 100%);
    max-width: min(320px, calc(100vw - 24px));
    max-height: min(420px, calc(100dvh - 96px));
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 6px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-border-overlay);
    background: var(--mv-surface-overlay);
    color: var(--primary-text-color, #212121);
    box-shadow: var(--mv-shadow-popover);
    animation: mv-panel-in var(--mv-dur-fast) var(--mv-ease-out) backwards;
  }

  .mv-menu-panel:not([popover]) {
    position: absolute;
    top: calc(100% + 6px);
    inset-inline-end: 0;
    z-index: 40;
  }

  .mv-menu-panel:not([popover]).is-align-start {
    inset-inline-start: 0;
    inset-inline-end: auto;
  }

  .mv-menu-panel:not([popover])[data-popout-placement="above"] {
    top: auto;
    bottom: calc(100% + 6px);
  }

  .mv-menu-panel:not([popover])[data-popout-shifted] {
    translate: var(--mv-popout-shift-x, 0px) 0;
  }

  /* Top-layer popover menus: never set inset: auto outside @supports so unsupported browsers keep sane placement when inline fixed coords are absent. */
  [popover].mv-menu-panel {
    margin: 0;
    min-width: 220px;
    max-height: min(420px, calc(100dvh - 96px));
    overflow-y: auto;
    overscroll-behavior: contain;
    border: 1px solid var(--mv-border-overlay);
    background: var(--mv-surface-overlay);
  }

  [popover].mv-menu-panel:not(:popover-open) {
    display: none;
  }

  @supports not selector(:popover-open) {
    [popover].mv-menu-panel:not(.\:popover-open) {
      display: none;
    }
  }

  [popover].mv-menu-panel:is(:popover-open, .\:popover-open) {
    display: flex;
  }

  /* Progressive CSS Anchor Positioning only when explicitly opted in via data-mv-anchor-popover. */
  @supports (position-area: block-end) {
    [popover].mv-menu-panel[data-mv-anchor-popover] {
      inset: auto;
      margin: 0;
      position-area: block-end span-inline-start;
      position-try-fallbacks: flip-block, flip-inline, flip-block flip-inline;
    }

    [popover].mv-menu-panel[data-mv-anchor-popover].is-align-start {
      position-area: block-end span-inline-end;
    }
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
    color: var(--mv-subtle-muted);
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
    background: color-mix(in oklab, var(--error-color, #e53935) 20%, var(--mv-surface-card));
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
    border-block-start: 1px solid var(--mv-divider);
    margin-block-start: 2px;
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
  }

  @supports (text-box: trim-both cap alphabetic) {
    :where(.mv-menu-item)
      > span:where(:not(.mv-sr-only):not(.mv-chip-truncate):not(.mv-truncate)) {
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
      border-block-start-color: CanvasText;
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
`)();
