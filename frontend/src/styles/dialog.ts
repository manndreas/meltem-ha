/**
 * Native `<dialog>` 3-Zone Sticky Modal Shell Stylesheet.
 *
 * Uses a flex column shell (`header` non-shrinking, `body` scrolling with
 * `overscroll-behavior: contain`, `footer` / `actions` sticky) so compact
 * landscape mobile viewports (e.g. 667x375) never clip modal action buttons,
 * while preserving scrollable surfaces for dialogs without `.mv-dialog-body`.
 */

import { css } from "lit";

export const MV_DIALOG_STYLES = /* @__PURE__ */ (() => css`
  dialog.mv-dialog {
    box-sizing: border-box;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--primary-text-color, #212121);
    max-width: min(var(--mv-dialog-max-width, 440px), calc(100vw - 24px));
    max-height: min(var(--mv-dialog-max-height, 90dvh), 720px);
    width: min(var(--mv-dialog-max-width, 440px), calc(100vw - 24px));
    overflow: hidden;
    border-radius: var(--mv-radius-l);
    box-shadow: var(--mv-shadow-popover);
  }

  dialog.mv-dialog[open] {
    display: flex;
    flex-direction: column;
    max-height: min(var(--mv-dialog-max-height, 90dvh), 720px);
    overflow: hidden;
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

  .mv-dialog-surface,
  .mv-dialog-shell {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
    max-height: 100%;
    gap: var(--mv-dialog-gap, 12px);
    padding: 18px;
    border-radius: var(--mv-radius-l);
    background: var(--mv-surface-overlay);
    color: var(--primary-text-color, #212121);
    border: 1px solid var(--mv-border-overlay);
    min-width: 0;
  }

  .mv-dialog-surface {
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .mv-dialog-shell,
  .mv-dialog-surface:has(> .mv-dialog-body) {
    overflow: hidden;
  }

  .mv-dialog-header {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-width: 0;
  }

  .mv-dialog-title {
    margin: 0;
    font-size: var(--mv-font-xl);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .mv-dialog-body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    margin: 0;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .mv-dialog-footer,
  .mv-dialog-actions {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 8px;
    padding-block-start: 6px;
    border-block-start: 1px solid var(--mv-divider);
  }

  @media (max-height: 500px) {
    dialog.mv-dialog,
    dialog.mv-dialog[open] {
      max-height: calc(100dvh - 16px);
    }

    .mv-dialog-surface,
    .mv-dialog-shell {
      padding: 12px 14px;
      gap: 8px;
    }
  }

  @media (forced-colors: active) {
    .mv-dialog-surface,
    .mv-dialog-shell {
      background: Canvas;
      color: CanvasText;
      border: 2px solid CanvasText;
    }
  }
`)();
