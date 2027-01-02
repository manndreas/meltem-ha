import { afterEach, describe, expect, it, vi } from "vitest";

import {
  bindDialogLightDismiss,
  isDialogBackdropClick,
  supportsDialogClosedBy,
} from "../src/shared/dialog_helper.ts";

describe("dialog_helper", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("sets closedby attribute and binds Safari backdrop-click fallback when closedBy is unsupported", () => {
    const dialog = document.createElement("dialog");
    const content = document.createElement("div");
    dialog.appendChild(content);
    document.body.appendChild(dialog);

    // Simulate a Safari browser without HTMLDialogElement.prototype.closedBy.
    const origDesc = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "closedBy");
    if (origDesc) {
      Reflect.deleteProperty(HTMLDialogElement.prototype, "closedBy");
    }

    try {
      expect(supportsDialogClosedBy()).toBe(false);
      vi.spyOn(dialog, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 100, 300, 200));

      let allowDismiss = true;
      const onClose = vi.fn();
      const unbind = bindDialogLightDismiss(dialog, onClose, {
        canDismiss: () => allowDismiss,
      });
      expect(dialog.getAttribute("closedby")).toBe("any");

      // Click on child element inside dialog does not close.
      content.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 10, clientY: 10 }));
      expect(onClose).not.toHaveBeenCalled();

      // Click on dialog element itself inside its bounding rect does not close.
      dialog.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 150, clientY: 150 }));
      expect(onClose).not.toHaveBeenCalled();

      // Click on dialog element outside its bounding rect (backdrop) invokes onClose.
      dialog.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 20, clientY: 20 }));
      expect(onClose).toHaveBeenCalledTimes(1);

      // When canDismiss() returns false, backdrop click is ignored.
      allowDismiss = false;
      dialog.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 20, clientY: 20 }));
      expect(onClose).toHaveBeenCalledTimes(1);

      // Cleanup detaches listener cleanly.
      allowDismiss = true;
      unbind();
      dialog.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 20, clientY: 20 }));
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      if (origDesc) {
        Object.defineProperty(HTMLDialogElement.prototype, "closedBy", origDesc);
      }
    }
  });

  it("skips JS backdrop fallback when native HTMLDialogElement.prototype.closedBy is supported", () => {
    const dialog = document.createElement("dialog");
    document.body.appendChild(dialog);
    const addSpy = vi.spyOn(dialog, "addEventListener");
    const origDesc = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "closedBy");

    Object.defineProperty(HTMLDialogElement.prototype, "closedBy", {
      configurable: true,
      get() {
        return "any";
      },
    });
    try {
      expect(supportsDialogClosedBy()).toBe(true);
      const onClose = vi.fn();
      const unbind = bindDialogLightDismiss(dialog, onClose, { canDismiss: () => false });
      expect(dialog.getAttribute("closedby")).toBe("none");
      expect(addSpy).not.toHaveBeenCalled();
      unbind();
    } finally {
      if (origDesc) {
        Object.defineProperty(HTMLDialogElement.prototype, "closedBy", origDesc);
      } else {
        Reflect.deleteProperty(HTMLDialogElement.prototype, "closedBy");
      }
    }
  });

  it("treats direct click on a 0x0 dialog rect as a backdrop click for headless DOM shims", () => {
    const dialog = document.createElement("dialog");
    document.body.appendChild(dialog);
    vi.spyOn(dialog, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 0, 0));
    const ev = new MouseEvent("click", { clientX: 0, clientY: 0 });
    Object.defineProperty(ev, "target", { value: dialog });
    expect(isDialogBackdropClick(dialog, ev)).toBe(true);
  });
});
