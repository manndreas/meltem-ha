import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

import type { MeltemFilterMaintenanceCard } from "../../src/cards/filters/filter-maintenance-card.ts";
import type { MeltemSystemHealthCard } from "../../src/cards/system_health/system-health-card.ts";
import type { MeltemUnitSettingsCard } from "../../src/cards/unit_settings/unit-settings-card.ts";
import {
  assertNoOverflow,
  makeBrowserFilterPayload,
  makeBrowserHass,
  makeBrowserHealthPayload,
  makeBrowserUnitSettingsPayload,
  mountCard,
  setupBrowserSuite,
} from "./browser_helpers.ts";

setupBrowserSuite();

describe("Meltem admin & maintenance cards in real Chromium", () => {
  it("meltem-unit-settings-card renders curves, steppers, 2-col 1+2 stacking, SVG floor, focus ring, and hidden badge cleanly", async () => {
    const settingsPayload = makeBrowserUnitSettingsPayload();

    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [760, false, false],
      [840, false, false],
      [840, false, true],
      [1280, false, false],
    ] as const) {
      const { card, haCard, cleanup } = await mountCard<MeltemUnitSettingsCard>({
        tag: "mv-browser-unit-settings-card",
        width,
        dark,
        rtl,
        config: { unit: "slave_2", show_header: true },
        hass: makeBrowserHass(settingsPayload),
        waitForSelector: ".us-disclosure-btn",
      });

      // Default collapsed state: curves compact, zero horizontal overflow
      expect(card.shadowRoot?.querySelectorAll(".us-curve-svg")).toHaveLength(0);
      assertNoOverflow(haCard, `unit-settings collapsed@${width}`);
      for (const btn of Array.from(
        card.shadowRoot?.querySelectorAll<HTMLElement>(".us-disclosure-btn") ?? [],
      )) {
        assertNoOverflow(btn, `unit-settings disclosure@${width}`);
      }
      const collapsedHeight = haCard.getBoundingClientRect().height;

      // Expand all disclosures and trigger dirty save bar
      for (const btn of Array.from(
        card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".us-disclosure-btn") ?? [],
      )) {
        btn.click();
      }
      await card.updateComplete;
      expect(card.shadowRoot?.querySelectorAll(".us-curve-svg")).toHaveLength(2);
      expect(haCard.getBoundingClientRect().height).toBeGreaterThan(collapsedHeight + 150);
      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".us-step-btn")[1]?.click();
      await card.updateComplete;

      // Verify SVG text stays >= 12px effective rendered size, keeps LTR axes in RTL,
      // and renders every SVG label inside viewBox bounds with zero overlap.
      const svgs = Array.from(card.shadowRoot!.querySelectorAll<SVGSVGElement>(".us-curve-svg"));
      expect(svgs).toHaveLength(2);
      for (const svg of svgs) {
        const rect = svg.getBoundingClientRect();
        expect(rect.width).toBeGreaterThan(120);
        expect(rect.height).toBeGreaterThan(40);
        expect(getComputedStyle(svg).direction).toBe("ltr");

        const svgLabel = svg.querySelector<SVGTextElement>(".us-svg-level")!;
        const scale = Math.min(
          rect.width / (svg.viewBox.baseVal.width || 300),
          rect.height / (svg.viewBox.baseVal.height || 128),
        );
        expect(
          Number.parseFloat(getComputedStyle(svgLabel).fontSize) * scale,
        ).toBeGreaterThanOrEqual(12);

        const texts = Array.from(svg.querySelectorAll<SVGTextElement>("text"));
        for (const textEl of texts) {
          const r = textEl.getBoundingClientRect();
          expect(r.left, `SVG label "${textEl.textContent}" left@${width}`).toBeGreaterThanOrEqual(
            rect.left - 1,
          );
          expect(r.right, `SVG label "${textEl.textContent}" right@${width}`).toBeLessThanOrEqual(
            rect.right + 1,
          );
          expect(r.top, `SVG label "${textEl.textContent}" top@${width}`).toBeGreaterThanOrEqual(
            rect.top - 1,
          );
          expect(r.bottom, `SVG label "${textEl.textContent}" bottom@${width}`).toBeLessThanOrEqual(
            rect.bottom + 1,
          );
        }

        const xLabels = texts
          .filter((t) => Math.abs(Number.parseFloat(t.getAttribute("y") ?? "0") - 123) < 2)
          .map((t) => t.getBoundingClientRect())
          .sort((a, b) => a.left - b.left);
        for (let i = 1; i < xLabels.length; i += 1) {
          expect(
            xLabels[i].left,
            `X-axis labels overlap@${width} rtl=${rtl}`,
          ).toBeGreaterThanOrEqual(xLabels[i - 1].right - 0.5);
        }

        const levelRects = Array.from(svg.querySelectorAll<SVGTextElement>(".us-svg-level"))
          .map((t) => t.getBoundingClientRect())
          .sort((a, b) => a.top - b.top);
        for (let i = 1; i < levelRects.length; i += 1) {
          expect(levelRects[i].top, `Level labels overlap@${width}`).toBeGreaterThanOrEqual(
            levelRects[i - 1].bottom - 0.5,
          );
        }

        const liveDot = svg.querySelector<SVGCircleElement>("circle");
        if (liveDot) {
          expect(getComputedStyle(liveDot).fill).not.toBe("none");
        }
      }

      assertNoOverflow(haCard, `unit-settings expanded@${width}`);
      for (const el of Array.from(
        card.shadowRoot?.querySelectorAll<HTMLElement>(".us-field, .us-stepper") ?? [],
      )) {
        assertNoOverflow(el, `unit-settings field@${width}`);
      }

      // At 840px (2-col curves), each .us-section is < 480px so .us-fields-grid stacks 1+2
      if (width === 840) {
        const grid = card.shadowRoot!.querySelector<HTMLElement>(".us-fields-grid")!;
        expect(getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/)).toHaveLength(2);
      }

      expect(
        getComputedStyle(card.shadowRoot!.querySelector<HTMLElement>(".us-num-inner")!).alignItems,
      ).toBe("baseline");

      if (rtl) {
        const rtlDrillIcon = card.shadowRoot!.querySelector<HTMLElement>(
          '.us-field-label-btn .mv-drill-icon[icon="mdi:chevron-right"]',
        )!;
        expect(getComputedStyle(rtlDrillIcon).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
      }

      // Keyboard Tab focus onto number input shows a visible >= 2px focus ring on .us-num-wrap
      if (width === 760 && !dark) {
        const firstMinus = card.shadowRoot!.querySelector<HTMLButtonElement>(".us-step-btn")!;
        const firstWrap = card.shadowRoot!.querySelector<HTMLElement>(".us-num-wrap")!;
        firstMinus.focus();
        await userEvent.tab();
        const style = getComputedStyle(firstWrap);
        expect(style.outlineStyle).not.toBe("none");
        expect(Number.parseFloat(style.outlineWidth)).toBeGreaterThanOrEqual(2);
      }

      // Verify SVG axis labels and subtle-surface field/dirty/write colors meet WCAG 2.1 AA
      if (width === 360 && !rtl) {
        const canvas = document.createElement("canvas");
        canvas.width = 1;
        canvas.height = 1;
        const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
        const toRgba = (cssColor: string): [number, number, number, number] => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = "rgba(0,0,0,0)";
          ctx.fillStyle = cssColor;
          ctx.fillRect(0, 0, 1, 1);
          const d = ctx.getImageData(0, 0, 1, 1).data;
          return [d[0], d[1], d[2], d[3] / 255];
        };
        const over = (
          fg: [number, number, number, number],
          bg: [number, number, number],
        ): [number, number, number] => [
          Math.round(fg[0] * fg[3] + bg[0] * (1 - fg[3])),
          Math.round(fg[1] * fg[3] + bg[1] * (1 - fg[3])),
          Math.round(fg[2] * fg[3] + bg[2] * (1 - fg[3])),
        ];
        const lum = (rgb: [number, number, number]): number => {
          const [r, g, b] = rgb.map((v) => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const ratio = (a: [number, number, number], b: [number, number, number]): number => {
          const l1 = lum(a);
          const l2 = lum(b);
          return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        };
        const baseBg: [number, number, number] = dark ? [28, 28, 28] : [255, 255, 255];
        const mode = dark ? "Dark" : "Light";

        const curveWrap = card.shadowRoot!.querySelector<HTMLElement>(".us-curve-wrap")!;
        const curveBg = over(toRgba(getComputedStyle(curveWrap).backgroundColor), baseBg);
        const svgLabelFill = over(
          toRgba(getComputedStyle(curveWrap.querySelector<SVGTextElement>(".us-svg-label")!).fill),
          curveBg,
        );
        expect(ratio(svgLabelFill, curveBg), `${mode} .us-svg-label`).toBeGreaterThanOrEqual(4.5);

        const dirtyField = card.shadowRoot!.querySelector<HTMLElement>(".us-field.is-dirty")!;
        const dirtyFieldBg = over(toRgba(getComputedStyle(dirtyField).backgroundColor), baseBg);
        const fieldLabelFg = over(
          toRgba(
            getComputedStyle(dirtyField.querySelector<HTMLElement>(".us-field-label-btn")!).color,
          ),
          dirtyFieldBg,
        );
        expect(
          ratio(fieldLabelFg, dirtyFieldBg),
          `${mode} .us-field-label-btn`,
        ).toBeGreaterThanOrEqual(4.5);
        const fieldFootFg = over(
          toRgba(getComputedStyle(dirtyField.querySelector<HTMLElement>(".us-field-foot")!).color),
          dirtyFieldBg,
        );
        expect(ratio(fieldFootFg, dirtyFieldBg), `${mode} .us-field-foot`).toBeGreaterThanOrEqual(
          4.5,
        );
        const dirtyDotRgb = over(
          toRgba(
            getComputedStyle(dirtyField.querySelector<HTMLElement>(".us-dirty-dot")!)
              .backgroundColor,
          ),
          dirtyFieldBg,
        );
        expect(ratio(dirtyDotRgb, dirtyFieldBg), `${mode} .us-dirty-dot`).toBeGreaterThanOrEqual(
          3.0,
        );
        const confirmedRgb = over(
          toRgba(
            getComputedStyle(dirtyField.querySelector<HTMLElement>(".us-write-tag.is-confirmed")!)
              .color,
          ),
          dirtyFieldBg,
        );
        expect(
          ratio(confirmedRgb, dirtyFieldBg),
          `${mode} .us-write-tag.is-confirmed`,
        ).toBeGreaterThanOrEqual(3.0);

        const humDisclosure = card.shadowRoot!.querySelector<HTMLElement>(
          '.us-disclosure-btn[data-curve="humidity"]',
        )!;
        const humDiscBg = over(toRgba(getComputedStyle(humDisclosure).backgroundColor), baseBg);
        const curveIconRgb = over(
          toRgba(
            getComputedStyle(humDisclosure.querySelector<HTMLElement>(".us-curve-icon")!).color,
          ),
          humDiscBg,
        );
        expect(
          ratio(curveIconRgb, humDiscBg),
          `${mode} humidity .us-curve-icon`,
        ).toBeGreaterThanOrEqual(3.0);

        const unitChip = card.shadowRoot!.querySelector<HTMLElement>(".us-unit-name")!;
        const unitChipBg = over(toRgba(getComputedStyle(unitChip).backgroundColor), baseBg);
        const unitChipFg = over(toRgba(getComputedStyle(unitChip).color), unitChipBg);
        expect(ratio(unitChipFg, unitChipBg), `${mode} .us-unit-name`).toBeGreaterThanOrEqual(4.5);
      }

      cleanup();
    }

    // Hidden unit/profile badges render cleanly without overflow at 360px & 1280px
    for (const width of [360, 1280] as const) {
      const { card, haCard, cleanup } = await mountCard<MeltemUnitSettingsCard>({
        tag: "mv-browser-unit-settings-card",
        width,
        height: 900,
        config: {
          unit: "slave_2",
          show_header: true,
          show_unit_badge: false,
          show_profile_badge: false,
        },
        hass: makeBrowserHass(
          makeBrowserUnitSettingsPayload({
            operation_mode: "manual",
            supports_co2_control: false,
            co2_extract_air: null,
            co2_settings: [],
          }),
        ),
        waitForSelector: ".mv-card-header",
      });
      expect(card.shadowRoot?.querySelector(".us-unit-name")).toBeNull();
      assertNoOverflow(haCard, `unit-settings hidden-badge@${width}`);
      cleanup();
    }

    // Boundary curve values (start === rampEnd, loPct === hiPct, live at edges, wide CO2 trigger)
    // keep every SVG label inside the plot viewBox with zero overlap at 360px mobile.
    const boundaryPayload = makeBrowserUnitSettingsPayload({
      humidity_extract_air: 35,
      co2_extract_air: 1600,
    });
    boundaryPayload.humidity_settings[0] = {
      ...boundaryPayload.humidity_settings[0],
      value: 95,
      write_status: "mismatch",
      write_status_detail: "Readback differed from target.",
    };
    boundaryPayload.humidity_settings[1] = { ...boundaryPayload.humidity_settings[1], value: 100 };
    boundaryPayload.humidity_settings[2] = { ...boundaryPayload.humidity_settings[2], value: 100 };
    boundaryPayload.co2_settings[0] = { ...boundaryPayload.co2_settings[0], value: 1080 };
    boundaryPayload.external_input_enabled = true;
    boundaryPayload.external_input_settings = boundaryPayload.external_input_settings.map(
      (field, idx) => ({
        ...field,
        entity_id: `number.living_ext_${idx}`,
        enabled: true,
        value: idx === 0 ? 100 : 240,
      }),
    );
    const {
      card: boundaryCard,
      haCard: boundaryHaCard,
      cleanup: cleanupBoundary,
    } = await mountCard<MeltemUnitSettingsCard>({
      tag: "mv-browser-unit-settings-card",
      width: 360,
      height: 900,
      config: { unit: "slave_2", default_expand_curves: true },
      hass: makeBrowserHass(boundaryPayload, "de"),
      waitForSelector: ".us-curve-svg",
    });
    assertNoOverflow(boundaryHaCard, "unit-settings boundary@360");
    for (const svg of Array.from(
      boundaryCard.shadowRoot!.querySelectorAll<SVGSVGElement>(".us-curve-svg"),
    )) {
      const svgRect = svg.getBoundingClientRect();
      const texts = Array.from(svg.querySelectorAll<SVGTextElement>("text"));
      for (const textEl of texts) {
        const r = textEl.getBoundingClientRect();
        expect(r.left, `Boundary SVG label "${textEl.textContent}" left`).toBeGreaterThanOrEqual(
          svgRect.left - 1,
        );
        expect(r.right, `Boundary SVG label "${textEl.textContent}" right`).toBeLessThanOrEqual(
          svgRect.right + 1,
        );
      }
      const xLabels = texts
        .filter((t) => Math.abs(Number.parseFloat(t.getAttribute("y") ?? "0") - 123) < 2)
        .map((t) => t.getBoundingClientRect())
        .sort((a, b) => a.left - b.left);
      for (let i = 1; i < xLabels.length; i += 1) {
        expect(xLabels[i].left).toBeGreaterThanOrEqual(xLabels[i - 1].right - 0.5);
      }
    }

    // Write-status tooltip keeps >= 1px separation beyond its -7px halo and elevates its .us-section on open
    const writeTip =
      boundaryCard.shadowRoot!.querySelector<HTMLElement>("mv-tooltip.us-write-tip")!;
    const writeTipBtn = writeTip.shadowRoot!.querySelector<HTMLButtonElement>("button")!;
    const tipField = writeTip.closest<HTMLElement>(".us-field")!;
    const stepBtnsInField = Array.from(
      tipField.querySelectorAll<HTMLButtonElement>(".us-step-btn"),
    );
    const tipTopHalo = writeTipBtn.getBoundingClientRect().top - 7;
    for (const btn of stepBtnsInField) {
      expect(tipTopHalo, "write-tip -7px halo clears stepper button").toBeGreaterThanOrEqual(
        btn.getBoundingClientRect().bottom + 0.5,
      );
    }
    const tipSection = writeTip.closest<HTMLElement>(".us-section")!;
    writeTipBtn.click();
    await boundaryCard.updateComplete;
    expect(getComputedStyle(tipSection).zIndex).toBe("25");
    writeTipBtn.click();
    await boundaryCard.updateComplete;

    // German 230V external input fields (240 Min.) fit 360px 1+2 grid even while focused
    boundaryCard.shadowRoot
      ?.querySelector<HTMLButtonElement>('.us-disclosure-btn[data-section="external_input"]')
      ?.click();
    await boundaryCard.updateComplete;
    const extInputs = Array.from(
      boundaryCard.shadowRoot!.querySelectorAll<HTMLInputElement>(
        '[id$="-ext-body"] input.us-num-input',
      ),
    );
    expect(extInputs).toHaveLength(3);
    extInputs[1].focus();
    await boundaryCard.updateComplete;
    assertNoOverflow(boundaryHaCard, "unit-settings external-input focused@360");
    for (const el of Array.from(
      boundaryCard.shadowRoot!.querySelectorAll<HTMLElement>(
        '[id$="-ext-body"] .us-field, [id$="-ext-body"] .us-stepper, [id$="-ext-body"] .us-num-wrap',
      ),
    )) {
      assertNoOverflow(el, "unit-settings external-input field@360");
    }

    // Invalid curve disclosure preserves its red error border on hover (never turns blue)
    const humStartInput =
      boundaryCard.shadowRoot!.querySelector<HTMLInputElement>("input.us-num-input")!;
    humStartInput.value = "96";
    humStartInput.dispatchEvent(new Event("change", { bubbles: true }));
    await boundaryCard.updateComplete;
    const invalidDisc = boundaryCard.shadowRoot!.querySelector<HTMLButtonElement>(
      '.us-disclosure-btn[data-curve="humidity"]',
    )!;
    expect(invalidDisc.classList.contains("is-invalid")).toBe(true);
    await userEvent.hover(invalidDisc);
    await expect.poll(() => getComputedStyle(invalidDisc).borderTopColor).toBe("rgb(219, 68, 55)");
    const invalidNumWrap = boundaryCard.shadowRoot!.querySelector<HTMLElement>(
      ".us-field.is-invalid .us-num-wrap",
    )!;
    expect(getComputedStyle(invalidNumWrap).borderTopColor).not.toBe(
      getComputedStyle(boundaryHaCard).borderTopColor,
    );

    cleanupBoundary();
  });

  it("meltem-filter-maintenance-card renders without overflow, with vertical alignment, touch hitboxes, and RTL chevron flip", async () => {
    const sampleFilters = makeBrowserFilterPayload();

    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [760, false, true],
      [1280, false, false],
    ] as const) {
      const { card, haCard, cleanup } = await mountCard<MeltemFilterMaintenanceCard>({
        tag: "mv-browser-filter-maintenance-card",
        width,
        height: 900,
        dark,
        rtl,
        config: { show_header: true, room_navigation_enabled: true },
        hass: makeBrowserHass(sampleFilters),
        waitForSelector: ".mv-bordered-list",
      });

      assertNoOverflow(haCard, `filters@${width}`);
      expect(haCard.classList.contains("tone-red")).toBe(true);
      expect(getComputedStyle(haCard, "::before").display).toBe("block");

      if (width === 1280) {
        const filterTop = card.shadowRoot!.querySelector<HTMLElement>(".fm-filter-top")!;
        const nameBtn = filterTop.querySelector<HTMLElement>(".fm-filter-name-btn")!;
        const nameText = nameBtn.querySelector<HTMLElement>(".fm-filter-name-text")!;
        const drillIcon = nameBtn.querySelector<HTMLElement>(".mv-drill-icon")!;
        const statusChip = filterTop.querySelector<HTMLElement>(".fm-filter-status")!;
        expect(getComputedStyle(nameBtn).alignItems).toBe("center");
        expect(getComputedStyle(nameText).alignItems).toBe("baseline");
        const mid = (r: DOMRect) => r.top + r.height / 2;
        const textMid = mid(nameText.getBoundingClientRect());
        expect(Math.abs(textMid - mid(drillIcon.getBoundingClientRect()))).toBeLessThanOrEqual(2);
        expect(Math.abs(textMid - mid(statusChip.getBoundingClientRect()))).toBeLessThanOrEqual(2);
      }

      if (width === 360 && !dark && !rtl) {
        for (const ctrl of Array.from(
          card.shadowRoot?.querySelectorAll<HTMLElement>(
            "button.mv-chip, .fm-filter-name-btn, .fm-meta-link",
          ) ?? [],
        )) {
          expect(ctrl.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
        }
      }

      if (rtl) {
        const rtlDrillIcon = card.shadowRoot!.querySelector<HTMLElement>(
          '.fm-filter-name-btn .mv-drill-icon[icon="mdi:chevron-right"]',
        )!;
        expect(getComputedStyle(rtlDrillIcon).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
      }

      // Progress track stays visibly delineated from the card surface in both Light & Dark themes
      const trackStyle = getComputedStyle(
        card.shadowRoot!.querySelector<HTMLElement>(".fm-bar-track")!,
      );
      expect(trackStyle.backgroundColor).not.toBe(getComputedStyle(haCard).backgroundColor);
      expect(trackStyle.boxShadow).not.toBe("none");

      cleanup();
    }

    // Polymorphic link vs button name rows match height, keyboard focus rings render,
    // and long unbreakable names + mixed hour links/spans wrap without overflow at 360px & 440px.
    const edgePayload = makeBrowserFilterPayload({
      filters: [
        {
          ...sampleFilters.filters[0],
          name: "Hauswirtschaftsraum_Obergeschoss_Nordseite",
          profile_label: "M-WRG-II (-F/-CO2)",
          fan_motor_hours_entity_id: null,
        },
        sampleFilters.filters[1],
      ],
    });
    for (const width of [360, 440] as const) {
      const linkView = await mountCard<MeltemFilterMaintenanceCard>({
        tag: "mv-browser-filter-maintenance-card",
        width,
        height: 900,
        config: { show_header: true, room_navigation_enabled: true },
        hass: makeBrowserHass(edgePayload),
        waitForSelector: "a.fm-filter-name-btn",
      });
      assertNoOverflow(linkView.haCard, `filters long-name@${width}`);
      for (const row of Array.from(
        linkView.card.shadowRoot?.querySelectorAll<HTMLElement>(".fm-filter-row") ?? [],
      )) {
        assertNoOverflow(row, `filters row@${width}`);
      }
      const linkBtn =
        linkView.card.shadowRoot!.querySelectorAll<HTMLElement>("a.fm-filter-name-btn")[1]!;
      const linkHeight = linkBtn.getBoundingClientRect().height;
      expect(getComputedStyle(linkBtn).boxSizing).toBe("border-box");
      expect(linkHeight).toBeGreaterThanOrEqual(28);

      // Mixed interactive hour link + static hour span share the same vertical center on 440px
      if (width === 440) {
        const metaLink = linkView.card.shadowRoot!.querySelector<HTMLElement>(".fm-meta-link")!;
        const metaSpan =
          linkView.card.shadowRoot!.querySelector<HTMLElement>(".fm-filter-meta > span")!;
        const mid = (r: DOMRect) => r.top + r.height / 2;
        expect(
          Math.abs(mid(metaLink.getBoundingClientRect()) - mid(metaSpan.getBoundingClientRect())),
        ).toBeLessThanOrEqual(1);

        // Keyboard Tab produces a visible >= 2px focus ring on the name link and hour link
        const firstLink =
          linkView.card.shadowRoot!.querySelector<HTMLElement>("a.fm-filter-name-btn")!;
        firstLink.focus();
        await userEvent.tab();
        await userEvent.tab();
        const focusedMeta = linkView.card.shadowRoot!.activeElement as HTMLElement | null;
        expect(focusedMeta?.classList.contains("fm-meta-link")).toBe(true);
        const focusStyle = getComputedStyle(focusedMeta!);
        expect(focusStyle.outlineStyle).not.toBe("none");
        expect(Number.parseFloat(focusStyle.outlineWidth)).toBeGreaterThanOrEqual(2);
      }
      linkView.cleanup();

      const btnView = await mountCard<MeltemFilterMaintenanceCard>({
        tag: "mv-browser-filter-maintenance-card",
        width,
        height: 900,
        config: { show_header: true, room_navigation_enabled: false },
        hass: makeBrowserHass(edgePayload),
        waitForSelector: "button.fm-filter-name-btn",
      });
      assertNoOverflow(btnView.haCard, `filters standalone@${width}`);
      const standaloneBtn = btnView.card.shadowRoot!.querySelectorAll<HTMLElement>(
        "button.fm-filter-name-btn",
      )[1]!;
      expect(getComputedStyle(standaloneBtn).boxSizing).toBe("border-box");
      expect(
        Math.abs(standaloneBtn.getBoundingClientRect().height - linkHeight),
      ).toBeLessThanOrEqual(0.5);
      btnView.cleanup();
    }
  });

  it("meltem-system-health-card renders responsive grid columns, aligned KPIs, touch targets, and RTL arrow flip without overflow", async () => {
    const sampleHealth = makeBrowserHealthPayload();

    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [760, false, false],
      [880, false, false],
      [880, false, true],
      [1280, false, false],
    ] as const) {
      const { card, haCard, cleanup } = await mountCard<MeltemSystemHealthCard>({
        tag: "mv-browser-system-health-card",
        width,
        height: 1100,
        dark,
        rtl,
        config: {
          show_header: true,
          default_expand_diagnostics: true,
          room_navigation_enabled: true,
        },
        hass: makeBrowserHass(sampleHealth),
        waitForSelector: ".sh-kpi-grid",
      });

      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".sh-unit-summary")[1]?.click();
      card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger")?.click();
      await card.updateComplete;

      assertNoOverflow(haCard, `system-health@${width}`);
      for (const el of Array.from(
        card.shadowRoot?.querySelectorAll<HTMLElement>(
          ".sh-unit-summary, .sh-group-row, .sh-write-row",
        ) ?? [],
      )) {
        assertNoOverflow(el, `system-health row@${width}`);
      }
      expect(haCard.classList.contains("tone-amber")).toBe(true);
      expect(getComputedStyle(haCard, "::before").display).toBe("block");

      const openChevron = card.shadowRoot!.querySelector<HTMLElement>(
        ".mv-disclosure-btn .sh-chevron.open",
      )!;
      expect(openChevron.getBoundingClientRect().width).toBe(18);
      expect(openChevron.getBoundingClientRect().height).toBe(18);
      expect(getComputedStyle(openChevron).transform).toBe("matrix(-1, 0, 0, -1, 0, 0)");

      if (width === 880) {
        expect(getComputedStyle(card.shadowRoot!.querySelector(".sh-wrap")!).display).toBe("grid");
        expect(
          getComputedStyle(card.shadowRoot!.querySelector(".sh-kpi-grid")!)
            .gridTemplateColumns.trim()
            .split(/\s+/),
        ).toHaveLength(2);
        expect(
          getComputedStyle(card.shadowRoot!.querySelector(".sh-group-grid")!)
            .gridTemplateColumns.trim()
            .split(/\s+/),
        ).toHaveLength(1);
        expect(
          getComputedStyle(card.shadowRoot!.querySelector(".sh-cum-grid")!)
            .gridTemplateColumns.trim()
            .split(/\s+/),
        ).toHaveLength(2);
        for (const tile of Array.from(
          card.shadowRoot?.querySelectorAll<HTMLElement>(".mv-kpi-tile") ?? [],
        )) {
          assertNoOverflow(tile, `system-health tile@${width}`);
        }
      }

      if (width === 1280) {
        const kpiGrid = card.shadowRoot!.querySelector<HTMLElement>(".sh-kpi-grid")!;
        expect(getComputedStyle(kpiGrid).gridTemplateColumns.trim().split(/\s+/)).toHaveLength(4);
        expect(
          getComputedStyle(card.shadowRoot!.querySelector(".sh-group-grid")!)
            .gridTemplateColumns.trim()
            .split(/\s+/),
        ).toHaveLength(2);
        expect(
          getComputedStyle(card.shadowRoot!.querySelector(".sh-cum-grid")!)
            .gridTemplateColumns.trim()
            .split(/\s+/),
        ).toHaveLength(3);

        const gwKpiVals = Array.from(kpiGrid.querySelectorAll<HTMLElement>(".mv-kpi-val"));
        expect(gwKpiVals).toHaveLength(4);
        const firstValTop = gwKpiVals[0].getBoundingClientRect().top;
        for (const valEl of gwKpiVals.slice(1)) {
          expect(Math.abs(valEl.getBoundingClientRect().top - firstValTop)).toBeLessThanOrEqual(2);
        }

        const gwHeadChips = Array.from(
          card.shadowRoot?.querySelectorAll<HTMLElement>(".sh-gateway-head-badges .mv-chip") ?? [],
        );
        expect(gwHeadChips).toHaveLength(2);
        expect(
          Math.abs(
            gwHeadChips[0].getBoundingClientRect().height -
              gwHeadChips[1].getBoundingClientRect().height,
          ),
        ).toBeLessThanOrEqual(2);
      }

      if (width === 360 && !dark && !rtl) {
        for (const ctrl of Array.from(
          card.shadowRoot?.querySelectorAll<HTMLElement>("button, a[href]") ?? [],
        )) {
          expect(ctrl.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
        }

        const cardBg = getComputedStyle(haCard).backgroundColor;
        const cancelBtn = card.shadowRoot!.querySelector<HTMLElement>(".sh-confirm-cancel")!;
        const submitBtn = card.shadowRoot!.querySelector<HTMLElement>(".sh-confirm-submit")!;
        expect(getComputedStyle(cancelBtn).backgroundColor).toBe(cardBg);
        expect(getComputedStyle(submitBtn).backgroundColor).not.toBe(cardBg);

        const writesList = card.shadowRoot!.querySelector<HTMLElement>(".sh-writes-list")!;
        const writesHead = writesList.previousElementSibling as HTMLElement;
        expect(
          writesList.getBoundingClientRect().top - writesHead.getBoundingClientRect().bottom,
        ).toBeGreaterThanOrEqual(5);

        const firstUnitSummary =
          card.shadowRoot!.querySelectorAll<HTMLButtonElement>(".sh-unit-summary")[0]!;
        const secondUnitSummary =
          card.shadowRoot!.querySelectorAll<HTMLButtonElement>(".sh-unit-summary")[1]!;
        firstUnitSummary.focus();
        await userEvent.tab();
        expect(card.shadowRoot?.activeElement).toBe(secondUnitSummary);
        const focusStyle = getComputedStyle(secondUnitSummary);
        expect(focusStyle.outlineStyle).not.toBe("none");
        expect(Number.parseFloat(focusStyle.outlineWidth)).toBeGreaterThanOrEqual(2);
        expect(focusStyle.outlineOffset).toBe("-2px");
      }

      if (rtl && width === 880) {
        const arrowIcon = card.shadowRoot!.querySelector<HTMLElement>(
          '.sh-detail-actions ha-icon[icon="mdi:arrow-right"]',
        )!;
        expect(getComputedStyle(arrowIcon).transform).toContain("-1");
      }

      cleanup();
    }

    // Long unbreakable German unit names, unsupported read-group rows, and custom write keys
    // stay free of horizontal overflow at 360px mobile and right at the 480px 2-col boundary.
    const edgeHealth = makeBrowserHealthPayload({
      units: [
        {
          ...sampleHealth.units[1],
          name: "Hauswirtschaftsraum_Obergeschoss_Nordseite",
          read_groups: [
            {
              group: "rf_last_seen",
              stale: null,
              consecutive_failures: 1,
              last_successful_read: null,
              last_attempt: "2026-12-22T19:59:30Z",
              last_error: "IllegalDataAddressException_RegisterBlock43000",
            },
            sampleHealth.units[1].read_groups[0],
          ],
          recent_writes: [
            {
              write_key: "control_setting:very_long_custom_register_identifier_without_spaces",
              status: "failed",
              last_error: "ModbusGatewayBusyError_RetryExhaustedAfter3Attempts",
            },
          ],
          entities: {
            connectivity: "binary_sensor.bath_conn",
            last_successful_update: "sensor.bath_updated",
          },
        },
      ],
    });
    for (const width of [360, 528] as const) {
      const { card, haCard, cleanup } = await mountCard<MeltemSystemHealthCard>({
        tag: "mv-browser-system-health-card",
        width,
        height: 1100,
        config: { show_header: true, room_navigation_enabled: true },
        hass: makeBrowserHass(edgeHealth),
        waitForSelector: ".sh-unit-summary",
      });
      card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-unit-summary")?.click();
      await card.updateComplete;

      assertNoOverflow(haCard, `system-health edge@${width}`);
      for (const el of Array.from(
        card.shadowRoot?.querySelectorAll<HTMLElement>(
          ".sh-unit-summary, .sh-group-row, .sh-write-row",
        ) ?? [],
      )) {
        assertNoOverflow(el, `system-health edge row@${width}`);
      }

      if (width === 528) {
        expect(
          getComputedStyle(card.shadowRoot!.querySelector(".sh-group-grid")!)
            .gridTemplateColumns.trim()
            .split(/\s+/),
        ).toHaveLength(2);
      }

      const cardBg = getComputedStyle(haCard).backgroundColor;
      const neutralChip = card.shadowRoot!.querySelector<HTMLElement>(
        ".sh-unit-details > .sh-chip-row > .mv-chip:not(.is-error):not(.is-warn)",
      )!;
      const errorChip = card.shadowRoot!.querySelector<HTMLElement>(
        ".sh-unit-details > .sh-chip-row > .mv-chip.is-error",
      )!;
      expect(getComputedStyle(neutralChip).backgroundColor).toBe(cardBg);
      expect(getComputedStyle(errorChip).backgroundColor).not.toBe(cardBg);

      cleanup();
    }
  });
});
