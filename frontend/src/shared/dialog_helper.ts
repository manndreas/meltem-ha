/**
 * Shared native `<dialog>` light-dismiss helper (`closedby="any"` + Safari
 * backdrop-click fallback) and 3-zone sticky modal layout stylesheet
 * (`.mv-dialog-header` / `.mv-dialog-body` / `.mv-dialog-footer`).
 */

import { css } from "lit";

export interface DialogLightDismissOptions {
  /**
   * Optional predicate returning `false` while backdrop light-dismiss must be
   * blocked (for example during an active write or pairing submission).
   */
  readonly canDismiss?: () => boolean;
  /**
   * Whether to manage the declarative `closedby` attribute on the `<dialog>`
   * element automatically (defaults to `true`). Set to `false` when the host
   * template binds `closedby` reactively.
   */
  readonly manageAttribute?: boolean;
}

/** Feature-detect native HTML `<dialog closedby>` support (Chromium 134+, Firefox 141+). */
export function supportsDialogClosedBy(): boolean {
  return typeof HTMLDialogElement !== "undefined" && "closedBy" in HTMLDialogElement.prototype;
}

/**
 * Determine whether a `click` event on a modal `<dialog>` landed outside the
 * dialog content box (on its `::backdrop`), ignoring clicks on descendant nodes
 * or inside the dialog's bounding rectangle.
 */
export function isDialogBackdropClick(dialog: HTMLDialogElement, event: MouseEvent): boolean {
  if (event.target !== dialog) return false;
  const rect = dialog.getBoundingClientRect();
  // In headless DOM environments without layout geometry (0×0 rect), a direct
  // click dispatched on the `<dialog>` element itself represents a backdrop click.
  if (rect.width === 0 && rect.height === 0) return true;
  const isDialogContent =
    rect.top <= event.clientY &&
    event.clientY <= rect.top + rect.height &&
    rect.left <= event.clientX &&
    event.clientX <= rect.left + rect.width;
  return !isDialogContent;
}

/**
 * Enable accessible backdrop light-dismiss on a modal `<dialog>` via native
 * `closedby="any"` together with the mandatory Safari fallback for browsers
 * without `HTMLDialogElement.prototype.closedBy`.
 *
 * Returns a cleanup callback that detaches any fallback listener.
 */
export function bindDialogLightDismiss(
  dialog: HTMLDialogElement,
  onClose: () => void,
  options: DialogLightDismissOptions = {},
): () => void {
  const canDismiss = options.canDismiss ?? (() => true);
  if (options.manageAttribute !== false) {
    dialog.setAttribute("closedby", canDismiss() ? "any" : "none");
  }
  if (supportsDialogClosedBy()) {
    return () => {};
  }
  const onClick = (event: MouseEvent): void => {
    if (!canDismiss()) return;
    if (!isDialogBackdropClick(dialog, event)) return;
    onClose();
  };
  dialog.addEventListener("click", onClick);
  return () => {
    dialog.removeEventListener("click", onClick);
  };
}

/**
 * 3-zone sticky `<dialog>` layout overlay (`header` / scrollable `body` /
 * sticky `footer`) that keeps modal headers and action footers inside the
 * viewport on compact smartphone landscape viewports (`667×375`, `844×390`).
 */
export const MV_DIALOG_SHELL_STYLES = css`
  dialog.mv-dialog {
    max-height: min(92dvh, 720px);
    overflow: hidden;
  }

  dialog.mv-dialog[open] {
    display: flex;
    flex-direction: column;
  }

  .mv-dialog-surface {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .mv-dialog-header {
    flex: 0 0 auto;
    min-width: 0;
  }

  .mv-dialog-body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    min-width: 0;
  }

  .mv-dialog-body-text {
    margin: 0;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .mv-dialog-footer {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 8px;
    padding-block-start: 8px;
    border-block-start: 1px solid var(--mv-divider);
  }

  @media (max-height: 520px) {
    dialog.mv-dialog {
      max-height: min(92dvh, 720px);
    }

    .mv-dialog-surface {
      padding: 10px 14px;
      gap: 8px;
    }

    .mv-dialog-footer {
      padding-block-start: 6px;
    }
  }
`;
