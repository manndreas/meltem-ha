/**
 * Real-Chromium edge-case browser verification matrix for Meltem Modbus
 * overlays, 3-zone sticky modal dialogs, Top-Layer dropdown menus, pointer
 * airflow sliders, tooltip keyboard/singleton isolation, and forced-colors
 * high-contrast rendering.
 */

import { describe, expect, it } from "vitest";
import { commands, page, userEvent } from "vitest/browser";
import type { MeltemHouseControlCard } from "../../src/cards/house/house-card.ts";
import { houseCrossVentFavoritesStorageKey } from "../../src/cards/house/house-logic.ts";
import type { MeltemRoomCard } from "../../src/cards/room/room-card.ts";
import { MeltemAirflowSlider } from "../../src/components/airflow_slider.ts";
import { MeltemPairingDialog } from "../../src/components/pairing_dialog.ts";
import { MeltemTooltip } from "../../src/components/tooltip.ts";
import { makeGatewayPairingPayload } from "../helpers/fixtures.ts";
import {
  applyHaTheme,
  makeBrowserHass,
  makeBrowserHousePayload,
  makeBrowserRoomPayload,
  mountCard,
  setupBrowserSuite,
} from "./browser_helpers.ts";

setupBrowserSuite();

function queryRequired<T extends Element>(
  root: ParentNode | null | undefined,
  selector: string,
): T {
  const el = root?.querySelector<T>(selector) ?? null;
  expect(el, `Expected element matching "${selector}"`).not.toBeNull();
  if (!el) {
    throw new Error(`Expected element matching "${selector}"`);
  }
  return el;
}

async function nextFrame(
  ...elements: ReadonlyArray<{ updateComplete?: Promise<boolean> } | null>
): Promise<void> {
  await Promise.all(elements.map((el) => el?.updateComplete));
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

function assertRectInsideViewport(rect: DOMRect, label: string): void {
  expect(rect.width, `${label} width > 0`).toBeGreaterThan(0);
  expect(rect.height, `${label} height > 0`).toBeGreaterThan(0);
  expect(rect.top, `${label} top >= 0`).toBeGreaterThanOrEqual(0);
  expect(rect.bottom, `${label} bottom <= innerHeight`).toBeLessThanOrEqual(window.innerHeight + 1);
  expect(rect.left, `${label} left >= 0`).toBeGreaterThanOrEqual(0);
  expect(rect.right, `${label} right <= innerWidth`).toBeLessThanOrEqual(window.innerWidth + 1);
}

describe("Real-Chromium edge-case matrix", () => {
  it("keeps <mv-pairing-dialog> sticky action footer completely visible and clickable at 667x375 and 844x390 landscape", async () => {
    applyHaTheme(false);
    for (const [vpWidth, vpHeight] of [
      [667, 375],
      [844, 390],
    ] as const) {
      await page.viewport(vpWidth, vpHeight);
      const dlg = document.createElement("mv-pairing-dialog") as MeltemPairingDialog;
      expect(dlg).toBeInstanceOf(MeltemPairingDialog);
      dlg.lang = "de";
      dlg.entryId = "e1";
      dlg.freeSlaves = [4, 5, 6];
      dlg.pairing = makeGatewayPairingPayload();
      dlg.hass = makeBrowserHass(makeGatewayPairingPayload());
      let closeEvents = 0;
      dlg.addEventListener("mv-pairing-close", () => {
        closeEvents += 1;
        dlg.open = false;
      });
      dlg.open = true;
      document.body.appendChild(dlg);
      await nextFrame(dlg);

      const nativeDialog = queryRequired<HTMLDialogElement>(dlg.shadowRoot, "dialog.mv-pd-dialog");
      expect(nativeDialog.open).toBe(true);
      expect(nativeDialog.getAttribute("closedby")).toBe("any");

      // Expand advanced options so body content exceeds landscape height and forces inner scroll.
      const advBtn = queryRequired<HTMLButtonElement>(dlg.shadowRoot, ".mv-pd-advanced-btn");
      advBtn.click();
      await nextFrame(dlg);

      const header = queryRequired<HTMLElement>(dlg.shadowRoot, ".mv-dialog-header");
      const body = queryRequired<HTMLElement>(dlg.shadowRoot, ".mv-dialog-body");
      const footer = queryRequired<HTMLElement>(dlg.shadowRoot, ".mv-dialog-footer");
      const cancelBtn = queryRequired<HTMLButtonElement>(
        dlg.shadowRoot,
        ".mv-dialog-footer .mv-btn-secondary",
      );
      const nextBtn = queryRequired<HTMLButtonElement>(
        dlg.shadowRoot,
        ".mv-dialog-footer .mv-btn-primary",
      );

      const headerRect = header.getBoundingClientRect();
      const bodyRect = body.getBoundingClientRect();
      const footerRect = footer.getBoundingClientRect();
      const cancelRect = cancelBtn.getBoundingClientRect();
      const nextRect = nextBtn.getBoundingClientRect();

      assertRectInsideViewport(headerRect, `pairing@${vpWidth}x${vpHeight} header`);
      assertRectInsideViewport(footerRect, `pairing@${vpWidth}x${vpHeight} footer`);
      assertRectInsideViewport(cancelRect, `pairing@${vpWidth}x${vpHeight} cancel btn`);
      assertRectInsideViewport(nextRect, `pairing@${vpWidth}x${vpHeight} next btn`);
      expect(footerRect.bottom).toBeLessThanOrEqual(vpHeight);
      expect(nextRect.bottom).toBeLessThanOrEqual(vpHeight);
      expect(bodyRect.top).toBeGreaterThanOrEqual(headerRect.bottom - 1);
      expect(footerRect.top).toBeGreaterThanOrEqual(bodyRect.bottom - 1);

      // Verify primary footer button is directly clickable via hit-testing inside the viewport.
      const hitEl = dlg.shadowRoot?.elementFromPoint(
        nextRect.left + nextRect.width / 2,
        nextRect.top + nextRect.height / 2,
      );
      expect(hitEl === nextBtn || (hitEl != null && nextBtn.contains(hitEl))).toBe(true);

      cancelBtn.click();
      await nextFrame(dlg);
      expect(closeEvents).toBe(1);
      expect(nativeDialog.open).toBe(false);
      dlg.remove();
    }
  });

  it("keeps room-card mode menu and house-card menus inside 1280x800 and 360x800 viewports via Top-Layer positioning", async () => {
    const roomPayload = makeBrowserRoomPayload({
      operation_mode: "manual",
      operation_mode_options: [
        "inactive",
        "humidity_control",
        "co2_control",
        "intensive",
        "time_program",
      ],
      preset_options: ["low", "medium", "high", "off"],
      time_program_entity_id: "switch.living_schedule",
      time_program_active: true,
    });
    const housePayload = makeBrowserHousePayload();

    for (const [vpWidth, vpHeight] of [
      [1280, 800],
      [360, 800],
    ] as const) {
      // 1. Room card pinned near bottom inside an overflow:hidden ancestor.
      const roomMount = await mountCard<MeltemRoomCard>({
        tag: "mv-browser-room-card",
        width: vpWidth,
        height: vpHeight,
        hostWidth: Math.min(460, vpWidth - 16),
        config: {
          unit: "slave_2",
          layout: "full",
          navigation_path: "room-slave-2",
          settings_path: "settings",
        },
        hass: makeBrowserHass(roomPayload),
        waitForSelector: ".mv-mode-trigger",
      });
      roomMount.wrap.style.position = "fixed";
      roomMount.wrap.style.bottom = "12px";
      roomMount.wrap.style.left = "8px";
      roomMount.wrap.style.overflow = "hidden";
      await nextFrame(roomMount.card);

      const modeTrigger = queryRequired<HTMLButtonElement>(
        roomMount.card.shadowRoot,
        ".mv-mode-trigger",
      );
      modeTrigger.click();
      await nextFrame(roomMount.card);

      const modeMenu = queryRequired<HTMLElement>(roomMount.card.shadowRoot, ".mv-mode-menu");
      expect(modeMenu.matches(":popover-open")).toBe(true);
      assertRectInsideViewport(
        modeMenu.getBoundingClientRect(),
        `room-mode-menu@${vpWidth}x${vpHeight}`,
      );
      roomMount.cleanup();

      // 2. House card pinned near bottom with both mode menu and favorites menu.
      window.localStorage.setItem(
        houseCrossVentFavoritesStorageKey("e1"),
        JSON.stringify([
          {
            id: "fav-summer",
            name: "Sommerkühlung",
            supply_units: ["slave_2"],
            extract_units: ["slave_4"],
            airflow: 60,
            balance_airflow: true,
          },
        ]),
      );
      const houseMount = await mountCard<MeltemHouseControlCard>({
        tag: "mv-browser-house-card",
        width: vpWidth,
        height: vpHeight,
        hostWidth: Math.min(960, vpWidth - 16),
        config: {
          show_header: true,
          cross_ventilation_path: "cross-ventilation",
        },
        hass: makeBrowserHass(housePayload),
        waitForSelector: ".mv-preset-menu-trigger",
      });
      houseMount.wrap.style.position = "fixed";
      houseMount.wrap.style.bottom = "12px";
      houseMount.wrap.style.left = "8px";
      houseMount.wrap.style.overflow = "hidden";
      await nextFrame(houseMount.card);

      const presetTrigger = queryRequired<HTMLButtonElement>(
        houseMount.card.shadowRoot,
        ".mv-preset-menu-trigger",
      );
      presetTrigger.click();
      await nextFrame(houseMount.card);

      const houseModeMenu = queryRequired<HTMLElement>(
        houseMount.card.shadowRoot,
        ".mv-house-mode-menu",
      );
      expect(houseModeMenu.matches(":popover-open")).toBe(true);
      assertRectInsideViewport(
        houseModeMenu.getBoundingClientRect(),
        `house-mode-menu@${vpWidth}x${vpHeight}`,
      );

      const favTrigger = queryRequired<HTMLButtonElement>(
        houseMount.card.shadowRoot,
        ".mv-preset-cv",
      );
      favTrigger.click();
      await nextFrame(houseMount.card);

      const houseFavMenu = queryRequired<HTMLElement>(
        houseMount.card.shadowRoot,
        ".mv-house-fav-menu",
      );
      expect(houseFavMenu.matches(":popover-open")).toBe(true);
      assertRectInsideViewport(
        houseFavMenu.getBoundingClientRect(),
        `house-fav-menu@${vpWidth}x${vpHeight}`,
      );
      houseMount.cleanup();
    }
  });

  it("isolates <mv-tooltip> Escape inside an open <dialog> and enforces single-active tooltip singleton", async () => {
    await page.viewport(800, 600);
    applyHaTheme(false);

    // 1. Escape inside an open native <dialog> closes only the tooltip and leaves the dialog open.
    const dialog = document.createElement("dialog");
    dialog.setAttribute("closedby", "any");
    dialog.style.cssText = "padding: 24px;";
    const dialogTip = document.createElement("mv-tooltip") as MeltemTooltip;
    expect(dialogTip).toBeInstanceOf(MeltemTooltip);
    dialogTip.label = "Dialog hint";
    dialogTip.text = "Press Escape to dismiss only this tooltip.";
    dialog.appendChild(dialogTip);
    document.body.appendChild(dialog);
    dialog.showModal();
    await nextFrame(dialogTip);

    const dialogTipBtn = queryRequired<HTMLButtonElement>(
      dialogTip.shadowRoot,
      "button.mv-tip-btn",
    );
    const dialogTipBubble = queryRequired<HTMLElement>(dialogTip.shadowRoot, "#mv-tip-bubble");
    dialogTipBtn.click();
    await nextFrame(dialogTip);
    expect(dialog.open).toBe(true);
    expect(dialogTipBubble.matches(":popover-open")).toBe(true);

    await userEvent.keyboard("{Escape}");
    await nextFrame(dialogTip);
    expect(dialogTipBubble.matches(":popover-open")).toBe(false);
    expect(dialogTip.hasAttribute("data-open")).toBe(false);
    expect(dialog.open).toBe(true);

    // A second Escape with no open tooltip closes the enclosing dialog normally.
    await userEvent.keyboard("{Escape}");
    await nextFrame(dialogTip);
    expect(dialog.open).toBe(false);
    dialog.remove();

    // 2. Opening tooltip B immediately closes tooltip A.
    const tipA = document.createElement("mv-tooltip") as MeltemTooltip;
    tipA.label = "Hint A";
    tipA.text = "First tooltip";
    const tipB = document.createElement("mv-tooltip") as MeltemTooltip;
    tipB.label = "Hint B";
    tipB.text = "Second tooltip";
    document.body.append(tipA, tipB);
    await nextFrame(tipA, tipB);

    const btnA = queryRequired<HTMLButtonElement>(tipA.shadowRoot, "button.mv-tip-btn");
    const bubbleA = queryRequired<HTMLElement>(tipA.shadowRoot, "#mv-tip-bubble");
    const btnB = queryRequired<HTMLButtonElement>(tipB.shadowRoot, "button.mv-tip-btn");
    const bubbleB = queryRequired<HTMLElement>(tipB.shadowRoot, "#mv-tip-bubble");

    btnA.click();
    await nextFrame(tipA, tipB);
    expect(bubbleA.matches(":popover-open")).toBe(true);
    expect(bubbleB.matches(":popover-open")).toBe(false);

    btnB.click();
    await nextFrame(tipA, tipB);
    expect(bubbleA.matches(":popover-open")).toBe(false);
    expect(tipA.hasAttribute("data-open")).toBe(false);
    expect(bubbleB.matches(":popover-open")).toBe(true);
    expect(tipB.hasAttribute("data-open")).toBe(true);
  });

  it("handles <mv-airflow-slider> min > 0 zero-width fill and pointer track taps cleanly in LTR and RTL", async () => {
    await page.viewport(420, 600);
    applyHaTheme(false);

    const wrap = document.createElement("div");
    wrap.style.cssText = "width: 300px; padding: 24px; box-sizing: border-box;";
    const slider = document.createElement("mv-airflow-slider") as MeltemAirflowSlider;
    expect(slider).toBeInstanceOf(MeltemAirflowSlider);
    slider.min = 10;
    slider.max = 100;
    slider.step = 5;
    slider.value = 10;
    slider.autoModulated = true;
    slider.overrideHint = "→ Manuell";
    slider.label = "Zuluft";
    wrap.appendChild(slider);
    document.body.appendChild(wrap);
    await nextFrame(slider);

    const track = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-track-shell");
    const fill = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-fill");
    const handle = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-handle");
    const input = queryRequired<HTMLInputElement>(slider.shadowRoot, "input.mv-range-input");

    // At value === min (min = 10), active fill collapses strictly to 0px and interactive height >= 40px.
    expect(track.getBoundingClientRect().height).toBeGreaterThanOrEqual(40);
    expect(fill.classList.contains("is-at-min")).toBe(true);
    expect(handle.classList.contains("is-at-min")).toBe(true);
    expect(fill.getBoundingClientRect().width).toBe(0);
    expect(input.getAttribute("aria-valuetext")).toContain("→ Manuell");

    const commits: number[] = [];
    slider.addEventListener("airflow-commit", (ev) => {
      if (ev instanceof CustomEvent && typeof ev.detail?.value === "number") {
        commits.push(ev.detail.value);
      }
    });

    // Touch single-tap at midpoint of [10, 100] -> commits 55 cleanly.
    const trackRect = track.getBoundingClientRect();
    const midX = trackRect.left + trackRect.width * 0.5;
    const midY = trackRect.top + trackRect.height / 2;
    input.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: "touch",
        isPrimary: true,
        clientX: midX,
        clientY: midY,
      }),
    );
    window.dispatchEvent(
      new PointerEvent("pointerup", {
        bubbles: true,
        pointerId: 1,
        pointerType: "touch",
        isPrimary: true,
        clientX: midX,
        clientY: midY,
      }),
    );
    await nextFrame(slider);
    expect(commits).toEqual([55]);
    expect(slider.value).toBe(55);
    await expect.poll(() => fill.getBoundingClientRect().width).toBeGreaterThan(20);

    // Mouse tap at ~80% across track updates value cleanly.
    const highX = trackRect.left + trackRect.width * 0.8;
    input.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        pointerId: 2,
        pointerType: "mouse",
        button: 0,
        isPrimary: true,
        clientX: highX,
        clientY: midY,
      }),
    );
    window.dispatchEvent(
      new PointerEvent("pointerup", {
        bubbles: true,
        pointerId: 2,
        pointerType: "mouse",
        button: 0,
        isPrimary: true,
        clientX: highX,
        clientY: midY,
      }),
    );
    await nextFrame(slider);
    expect(commits).toEqual([55, 80]);
    expect(slider.value).toBe(80);

    // RTL touch tap near left (20% from physical left = 80% in RTL) resolves near 80.
    wrap.dir = "rtl";
    await nextFrame(slider);
    const rtlRect = track.getBoundingClientRect();
    const rtlX = rtlRect.left + rtlRect.width * 0.1;
    input.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        pointerId: 3,
        pointerType: "touch",
        isPrimary: true,
        clientX: rtlX,
        clientY: rtlRect.top + rtlRect.height / 2,
      }),
    );
    window.dispatchEvent(
      new PointerEvent("pointerup", {
        bubbles: true,
        pointerId: 3,
        pointerType: "touch",
        isPrimary: true,
        clientX: rtlX,
        clientY: rtlRect.top + rtlRect.height / 2,
      }),
    );
    await nextFrame(slider);
    expect(slider.value).toBe(90);
  });

  it("preserves forced-color-adjust: none on active Highlight elements under forced-colors: active", async () => {
    await page.viewport(480, 600);
    await commands.setForcedColors("active");

    const slider = document.createElement("mv-airflow-slider") as MeltemAirflowSlider;
    slider.min = 0;
    slider.max = 100;
    slider.value = 60;
    slider.autoModulated = true;
    slider.label = "Airflow";

    const tip = document.createElement("mv-tooltip") as MeltemTooltip;
    tip.label = "Contrast check";
    tip.text = "High-contrast active state";

    document.body.append(slider, tip);
    await nextFrame(slider, tip);

    const tipBtn = queryRequired<HTMLButtonElement>(tip.shadowRoot, "button.mv-tip-btn");
    tipBtn.click();
    await nextFrame(tip);

    const fill = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-fill");
    const handle = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-handle");
    const glyph = queryRequired<HTMLElement>(tip.shadowRoot, ".mv-tip-glyph");

    const fillStyle = getComputedStyle(fill);
    expect(fillStyle.forcedColorAdjust).toBe("none");
    expect(fillStyle.borderTopStyle).toBe("dashed");
    expect(getComputedStyle(handle).forcedColorAdjust).toBe("none");
    expect(getComputedStyle(glyph).forcedColorAdjust).toBe("none");
  });
});
