/**
 * Material 3 Form Controls: Segmented Controls, Native Selects & Toggle Switches.
 */

import { css } from "lit";

export const MV_SEGMENTED_STYLES = /* @__PURE__ */ (() => css`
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
    :where(.mv-seg-btn)
      > span:where(:not(.mv-sr-only):not(.mv-chip-truncate):not(.mv-truncate)) {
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
`)();

export const MV_SELECT_STYLES = /* @__PURE__ */ (() => css`
  .mv-select {
    appearance: none;
    -webkit-appearance: none;
    box-sizing: border-box;
    min-height: 40px;
    height: 40px;
    padding-block: 0;
    padding-inline: 12px 36px;
    border-radius: var(--mv-radius-m, 10px);
    border: 1px solid
      var(
        --mv-control-border,
        color-mix(in oklab, var(--primary-text-color, #212121) 68%, var(--mv-surface-card, #fff))
      );
    background-color: var(--mv-surface-tonal, rgba(127, 127, 127, 0.08));
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%236c7785' stroke-width='2.25' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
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
    background-color: var(--mv-surface-overlay, var(--mv-surface-card, #fff));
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
`)();

export const MV_SWITCH_STYLES = /* @__PURE__ */ (() => css`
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
    border: 1px solid color-mix(in oklab, var(--primary-text-color, #212121) 28%, transparent);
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
`)();
