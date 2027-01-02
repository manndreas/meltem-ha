/**
 * Meltem-local shared card pattern stylesheets (switches & native `<dialog>`).
 *
 * Kept intentionally separate from `styles/tokens.ts` so the cross-repo
 * Material 3 token core stays byte-aligned while Meltem cards share one
 * source of truth for toggle switches and modal dialogs.
 */

import { css } from "lit";

export const MV_SWITCH_STYLES = css`
  .mv-switch {
    appearance: none;
    box-sizing: border-box;
    position: relative;
    display: inline-flex;
    align-items: center;
    width: 44px;
    height: 26px;
    margin: 0;
    padding: 3px;
    border-radius: var(--mv-radius-pill);
    border: 1.5px solid var(--mv-control-border);
    background: var(--mv-surface-recessed);
    cursor: pointer;
    flex-shrink: 0;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      border-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-switch[aria-checked="true"],
  .mv-switch.is-checked {
    background: var(--mv-primary-fill);
    border-color: var(--mv-primary-fill);
  }

  .mv-switch:disabled {
    opacity: var(--mv-switch-disabled-opacity, 0.5);
    cursor: not-allowed;
  }

  .mv-switch-thumb {
    display: block;
    width: 18px;
    height: 18px;
    border-radius: var(--mv-radius-pill);
    background: var(--primary-text-color, #212121);
    transition:
      transform var(--mv-dur-normal) var(--mv-ease-standard),
      background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-switch[aria-checked="true"] .mv-switch-thumb,
  .mv-switch.is-checked .mv-switch-thumb {
    transform: translateX(18px);
    background: var(--mv-switch-thumb-active, #ffffff);
  }

  :host(:dir(rtl)) .mv-switch[aria-checked="true"] .mv-switch-thumb,
  :host(:dir(rtl)) .mv-switch.is-checked .mv-switch-thumb {
    transform: translateX(-18px);
  }

  /* Compact decorative switch track embedded inside a labeled toggle button. */
  .mv-switch.is-compact {
    width: 32px;
    height: 18px;
    padding: 1px;
    border: 1px solid color-mix(in srgb, var(--primary-text-color, #212121) 28%, transparent);
    background: var(--mv-control-border);
    cursor: inherit;
  }

  .mv-switch.is-compact .mv-switch-thumb {
    width: 14px;
    height: 14px;
    background: var(--mv-switch-thumb-active, #ffffff);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.28);
    transform: translateX(0);
    transition: transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-switch.is-compact[aria-checked="true"],
  .mv-switch.is-compact.is-checked {
    background: var(--mv-slider-fill-balanced);
    border-color: var(--mv-primary-accent);
  }

  .mv-switch.is-compact[aria-checked="true"] .mv-switch-thumb,
  .mv-switch.is-compact.is-checked .mv-switch-thumb {
    transform: translateX(14px);
    background: var(--mv-switch-thumb-active, #ffffff);
  }

  :host(:dir(rtl)) .mv-switch.is-compact[aria-checked="true"] .mv-switch-thumb,
  :host(:dir(rtl)) .mv-switch.is-compact.is-checked .mv-switch-thumb {
    transform: translateX(-14px);
  }

  @media (pointer: coarse) {
    .mv-switch:not(.is-compact) {
      min-height: 28px;
    }
  }

  @media (forced-colors: active) {
    .mv-switch {
      border-color: ButtonBorder;
      background: Canvas;
    }

    .mv-switch.is-compact {
      border: 1px solid ButtonBorder;
      background: Canvas;
    }

    .mv-switch[aria-checked="true"],
    .mv-switch.is-checked,
    .mv-switch.is-compact[aria-checked="true"],
    .mv-switch.is-compact.is-checked {
      forced-color-adjust: none;
      border-color: Highlight;
      background: Highlight;
      box-shadow: none;
    }

    .mv-switch-thumb,
    .mv-switch.is-compact .mv-switch-thumb {
      background: ButtonText;
    }

    .mv-switch[aria-checked="true"] .mv-switch-thumb,
    .mv-switch.is-checked .mv-switch-thumb,
    .mv-switch.is-compact[aria-checked="true"] .mv-switch-thumb,
    .mv-switch.is-compact.is-checked .mv-switch-thumb {
      background: HighlightText;
    }

    .mv-switch:disabled,
    .mv-switch.is-compact:disabled {
      forced-color-adjust: auto;
      background: ButtonFace;
      border-color: GrayText;
      opacity: 1;
    }

    .mv-switch:disabled .mv-switch-thumb,
    .mv-switch.is-compact:disabled .mv-switch-thumb {
      background: GrayText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-switch,
    .mv-switch-thumb,
    .mv-switch.is-compact .mv-switch-thumb {
      transition: none;
    }
  }
`;

export const MV_DIALOG_STYLES = css`
  dialog.mv-dialog {
    padding: 0;
    border: none;
    background: transparent;
    color: var(--primary-text-color, #212121);
    max-width: min(var(--mv-dialog-max-width, 440px), calc(100vw - 24px));
    max-height: calc(100dvh - 24px);
    width: min(var(--mv-dialog-max-width, 440px), calc(100vw - 24px));
    overflow: auto;
    border-radius: var(--mv-radius-l);
    box-shadow: var(--mv-shadow-popover);
  }

  dialog.mv-dialog[open] {
    display: flex;
    flex-direction: column;
  }

  dialog.mv-dialog:modal {
    overscroll-behavior: contain;
  }

  dialog.mv-dialog::backdrop {
    background: var(--mv-dialog-backdrop, rgba(0, 0, 0, 0.52));
    backdrop-filter: blur(2px);
    overflow: hidden;
    overscroll-behavior: contain;
  }

  .mv-dialog-surface {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: var(--mv-dialog-gap, 12px);
    padding: 18px;
    border-radius: var(--mv-radius-l);
    background: var(--mv-surface-overlay);
    color: var(--primary-text-color, #212121);
    border: 1px solid var(--mv-border-overlay);
    min-width: 0;
  }

  .mv-dialog-title {
    margin: 0;
    font-size: var(--mv-font-xl);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
  }

  .mv-dialog-body {
    margin: 0;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .mv-dialog-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 8px;
    padding-block-start: 6px;
    border-block-start: 1px solid var(--mv-divider);
  }

  @media (forced-colors: active) {
    .mv-dialog-surface {
      background: Canvas;
      color: CanvasText;
      border: 2px solid CanvasText;
    }
  }
`;
