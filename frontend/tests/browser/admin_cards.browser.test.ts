import { describe, expect, it, vi } from "vitest";
import { commands, userEvent } from "vitest/browser";

import type { MeltemDeviceConfigHubCard } from "../../src/cards/device_config_hub/device-config-hub-card.ts";
import type { MeltemFilterMaintenanceCard } from "../../src/cards/filters/filter-maintenance-card.ts";
import type { MeltemIntegrationSettingsCard } from "../../src/cards/integration_settings/integration-settings-card.ts";
import type { MeltemScheduleCard } from "../../src/cards/schedule/schedule-card.ts";
import type { MeltemSystemHealthCard } from "../../src/cards/system_health/system-health-card.ts";
import type { MeltemUnitSettingsCard } from "../../src/cards/unit_settings/unit-settings-card.ts";
import {
  DEVICE_CONFIG_SELECT_UNIT_EVENT,
  type DeviceConfigSelectUnitDetail,
  WS_COMMANDS,
} from "../../src/shared/ws_commands.ts";
import {
  makeGatewayPairingPayload,
  makeSettingField,
  makeSwitchSettingField,
  makeSystemHealthCumulative,
  makeSystemHealthReadGroup,
  makeSystemHealthSelfTest,
  makeSystemHealthSelfTestStep,
  makeSystemHealthSelfTestUnit,
  makeSystemHealthWriteItem,
  makeUnitTarget,
} from "../helpers/fixtures.ts";
import { createDeferred, makeSubHass } from "../helpers/hass.ts";
import {
  assertNoOverflow,
  type BrowserCardElement,
  compositeOver,
  contrastRatio,
  type MountCardOptions,
  type MountedCard,
  makeBrowserDeviceConfigHubPayload,
  makeBrowserFilterPayload,
  makeBrowserHass,
  makeBrowserHealthPayload,
  makeBrowserIntegrationSettingsPayload,
  makeBrowserUnitSchedulePayload,
  makeBrowserUnitSettingsPayload,
  mountCard,
  parseRgba,
  type RgbColor,
  setupBrowserSuite,
} from "./browser_helpers.ts";

setupBrowserSuite();

function requireShadow(host: Element, label: string): ShadowRoot {
  const root = host.shadowRoot;
  expect(root, `${label}: shadowRoot must exist`).not.toBeNull();
  if (!root) {
    throw new Error(`${label}: missing shadowRoot`);
  }
  return root;
}

function requireEl<T extends Element = HTMLElement>(
  root: ParentNode,
  selector: string,
  label: string,
): T {
  const el = root.querySelector<T>(selector);
  expect(el, `${label}: expected "${selector}"`).not.toBeNull();
  if (!el) {
    throw new Error(`${label}: missing "${selector}"`);
  }
  return el;
}

function requireClosest<T extends Element = HTMLElement>(
  el: Element,
  selector: string,
  label: string,
): T {
  const match = el.closest<T>(selector);
  expect(match, `${label}: expected ancestor "${selector}"`).not.toBeNull();
  if (!match) {
    throw new Error(`${label}: missing ancestor "${selector}"`);
  }
  return match;
}

function requireAll<T extends Element = HTMLElement>(
  root: ParentNode,
  selector: string,
  label: string,
  count: number | { min: number } = { min: 1 },
): T[] {
  const els = Array.from(root.querySelectorAll<T>(selector));
  if (typeof count === "number") {
    expect(els, `${label}: expected ${count} "${selector}"`).toHaveLength(count);
  } else {
    expect(
      els.length,
      `${label}: expected at least ${count.min} "${selector}"`,
    ).toBeGreaterThanOrEqual(count.min);
  }
  return els;
}

async function withMountedCard<T extends BrowserCardElement, R = void>(
  opts: MountCardOptions,
  fn: (mounted: MountedCard<T> & { root: ShadowRoot }) => Promise<R> | R,
): Promise<R> {
  const mounted = await mountCard<T>(opts);
  try {
    const root = requireShadow(mounted.card, `${opts.tag}@${opts.width}`);
    return await fn({ ...mounted, root });
  } finally {
    mounted.cleanup();
  }
}

function verticalMid(rect: DOMRect): number {
  return rect.top + rect.height / 2;
}

function resolveColorOver(cssColor: string, bg: RgbColor): RgbColor {
  return compositeOver(parseRgba(cssColor), bg);
}

function expectGridColumns(el: Element, expected: number, label: string): void {
  const style = getComputedStyle(el);
  expect(style.display, `${label}: display`).toBe("grid");
  const cols = style.gridTemplateColumns.trim();
  const count = cols === "" || cols === "none" ? 0 : cols.split(/\s+/).length;
  expect(count, `${label}: grid columns (${cols})`).toBe(expected);
}

function assertVisibleFocusRing(el: Element, label: string, expectedOffset?: string): void {
  const style = getComputedStyle(el);
  expect(style.outlineStyle, `${label}: focus outlineStyle`).not.toBe("none");
  expect(
    Number.parseFloat(style.outlineWidth),
    `${label}: focus outlineWidth >= 2px`,
  ).toBeGreaterThanOrEqual(2);
  if (expectedOffset !== undefined) {
    expect(style.outlineOffset, `${label}: focus outlineOffset`).toBe(expectedOffset);
  }
}

function assertTouchTargets(
  root: ShadowRoot,
  selector: string,
  label: string,
  minCount: number,
): void {
  for (const ctrl of requireAll(root, selector, label, { min: minCount })) {
    const rect = ctrl.getBoundingClientRect();
    const desc = `<${ctrl.tagName.toLowerCase()} class="${ctrl.className}">`;
    expect(rect.width, `${label}: ${desc} width >= 24px`).toBeGreaterThanOrEqual(24);
    expect(rect.height, `${label}: ${desc} height >= 24px`).toBeGreaterThanOrEqual(24);
  }
}

function assertCurveSvgLayout(
  svg: SVGSVGElement,
  label: string,
  opts: {
    expectedLevelCount: number;
    minXLabels: number;
    expectLiveDot: boolean;
  },
): void {
  const rect = svg.getBoundingClientRect();
  expect(rect.width, `${label}: SVG width`).toBeGreaterThan(120);
  expect(rect.height, `${label}: SVG height`).toBeGreaterThan(40);
  expect(getComputedStyle(svg).direction, `${label}: SVG direction`).toBe("ltr");

  const vbWidth = svg.viewBox.baseVal.width;
  const vbHeight = svg.viewBox.baseVal.height;
  expect(vbWidth, `${label}: SVG viewBox width`).toBeGreaterThan(0);
  expect(vbHeight, `${label}: SVG viewBox height`).toBeGreaterThan(0);

  const scale = Math.min(rect.width / vbWidth, rect.height / vbHeight);
  const texts = requireAll<SVGTextElement>(svg, "text", label, { min: 5 });
  for (const textEl of texts) {
    const textContent = textEl.textContent?.trim() ?? "";
    expect(
      Number.parseFloat(getComputedStyle(textEl).fontSize) * scale,
      `${label}: SVG text "${textContent}" effective font size >= 12px`,
    ).toBeGreaterThanOrEqual(12);

    const r = textEl.getBoundingClientRect();
    expect(r.left, `${label}: SVG label "${textContent}" left`).toBeGreaterThanOrEqual(
      rect.left - 1,
    );
    expect(r.right, `${label}: SVG label "${textContent}" right`).toBeLessThanOrEqual(
      rect.right + 1,
    );
    expect(r.top, `${label}: SVG label "${textContent}" top`).toBeGreaterThanOrEqual(rect.top - 1);
    expect(r.bottom, `${label}: SVG label "${textContent}" bottom`).toBeLessThanOrEqual(
      rect.bottom + 1,
    );
  }

  const xAxisY = vbHeight - 4;
  const xLabels = texts
    .filter((t) => Math.abs(Number.parseFloat(t.getAttribute("y") ?? "0") - xAxisY) < 2)
    .map((t) => t.getBoundingClientRect())
    .sort((a, b) => a.left - b.left);
  expect(xLabels.length, `${label}: X-axis label count`).toBeGreaterThanOrEqual(opts.minXLabels);
  for (let i = 1; i < xLabels.length; i += 1) {
    expect(xLabels[i].left, `${label}: X-axis labels overlap`).toBeGreaterThanOrEqual(
      xLabels[i - 1].right - 0.5,
    );
  }

  const levelRects = requireAll<SVGTextElement>(
    svg,
    ".us-svg-level",
    label,
    opts.expectedLevelCount,
  )
    .map((t) => t.getBoundingClientRect())
    .sort((a, b) => a.top - b.top);
  for (let i = 1; i < levelRects.length; i += 1) {
    expect(levelRects[i].top, `${label}: level labels overlap`).toBeGreaterThanOrEqual(
      levelRects[i - 1].bottom - 0.5,
    );
  }

  if (opts.expectLiveDot) {
    const liveDot = requireEl<SVGCircleElement>(svg, "circle", label);
    const fill = getComputedStyle(liveDot).fill;
    expect(fill, `${label}: live marker fill`).not.toBe("none");
    expect(parseRgba(fill)[3], `${label}: live marker alpha`).toBeGreaterThan(0);
  }
}

describe("Meltem admin & maintenance cards in real Chromium", () => {
  it("meltem-unit-settings-card renders 6 flat hairline sections, ii_fc_voc & ii_plain profiles, SVG floor, 320px reflow, RTL, and WCAG AA contrast cleanly", async () => {
    const fullVocPayload = makeBrowserUnitSettingsPayload({
      profile_label: "M-WRG-II (-FC VOC)",
      device_settings_synced_count: 33,
      device_settings_total_count: 33,
      copy_targets: [
        makeUnitTarget({ key: "slave_3", name: "Schlafzimmer", available: true }),
        makeUnitTarget({ key: "slave_4", name: "Büro", available: true }),
      ],
      device_settings: {
        intensive_airflow: makeSettingField({
          key: "intensive_airflow",
          entity_id: "number.living_intensive_airflow",
          value: 80,
          min_value: 0,
          max_value: 100,
          step: 1,
          unit: "m³/h",
        }),
        intensive_duration: makeSettingField({
          key: "intensive_duration",
          entity_id: "number.living_intensive_duration",
          value: 15,
          min_value: 0,
          max_value: 240,
          step: 1,
          unit: "min",
        }),
        keypad_low_airflow: makeSettingField({
          key: "keypad_low_airflow",
          entity_id: "number.living_keypad_low_airflow",
          value: 10,
          min_value: 0,
          max_value: 100,
          step: 1,
          unit: "m³/h",
        }),
        keypad_medium_airflow: makeSettingField({
          key: "keypad_medium_airflow",
          entity_id: "number.living_keypad_medium_airflow",
          value: 30,
          min_value: 0,
          max_value: 100,
          step: 1,
          unit: "m³/h",
        }),
        keypad_high_airflow: makeSettingField({
          key: "keypad_high_airflow",
          entity_id: "number.living_keypad_high_airflow",
          value: 60,
          min_value: 0,
          max_value: 100,
          step: 1,
          unit: "m³/h",
        }),
        keypad_key4_supply_airflow: makeSettingField({
          key: "keypad_key4_supply_airflow",
          entity_id: "number.living_key4_sup",
          value: 70,
          min_value: 0,
          max_value: 100,
          step: 1,
          unit: "m³/h",
        }),
        keypad_key4_extract_airflow: makeSettingField({
          key: "keypad_key4_extract_airflow",
          entity_id: "number.living_key4_ext",
          value: 70,
          min_value: 0,
          max_value: 100,
          step: 1,
          unit: "m³/h",
        }),
        interval_operating_airflow: makeSettingField({
          key: "interval_operating_airflow",
          entity_id: "number.living_int_op",
          value: 30,
          min_value: 0,
          max_value: 100,
          step: 1,
          unit: "m³/h",
        }),
        interval_pause_airflow: makeSettingField({
          key: "interval_pause_airflow",
          entity_id: "number.living_int_pause",
          value: 0,
          min_value: 0,
          max_value: 100,
          step: 1,
          unit: "m³/h",
        }),
        interval_operating_time: makeSettingField({
          key: "interval_operating_time",
          entity_id: "number.living_int_op_min",
          value: 60,
          min_value: 1,
          max_value: 1440,
          step: 1,
          unit: "min",
        }),
        interval_pause_time: makeSettingField({
          key: "interval_pause_time",
          entity_id: "number.living_int_pause_min",
          value: 60,
          min_value: 1,
          max_value: 1440,
          step: 1,
          unit: "min",
        }),
        temperature_program_airflow: makeSettingField({
          key: "temperature_program_airflow",
          entity_id: "number.living_temp_flow",
          value: 30,
          min_value: 0,
          max_value: 100,
          step: 1,
          unit: "m³/h",
        }),
        temperature_program_min_supply_temp: makeSettingField({
          key: "temperature_program_min_supply_temp",
          entity_id: "number.living_temp_min",
          value: 3.0,
          min_value: 0,
          max_value: 50,
          step: 0.5,
          unit: "°C",
        }),
        temperature_program_max_supply_temp: makeSettingField({
          key: "temperature_program_max_supply_temp",
          entity_id: "number.living_temp_max",
          value: 30.0,
          min_value: 0,
          max_value: 50,
          step: 0.5,
          unit: "°C",
        }),
        night_ventilation_supply_airflow: makeSettingField({
          key: "night_ventilation_supply_airflow",
          entity_id: "number.living_night_sup",
          value: 10,
          min_value: 0,
          max_value: 100,
          step: 1,
          unit: "m³/h",
        }),
        night_ventilation_extract_airflow: makeSettingField({
          key: "night_ventilation_extract_airflow",
          entity_id: "number.living_night_ext",
          value: 10,
          min_value: 0,
          max_value: 100,
          step: 1,
          unit: "m³/h",
        }),
        night_ventilation_duration: makeSettingField({
          key: "night_ventilation_duration",
          entity_id: "number.living_night_dur",
          value: 360,
          min_value: 0,
          max_value: 1440,
          step: 1,
          unit: "min",
        }),
        cross_air_supply_mode_supply_airflow: makeSettingField({
          key: "cross_air_supply_mode_supply_airflow",
          entity_id: "number.living_ca_ss",
          value: 50,
          min_value: 0,
          max_value: 100,
          step: 1,
          unit: "m³/h",
        }),
        cross_air_supply_mode_extract_airflow: makeSettingField({
          key: "cross_air_supply_mode_extract_airflow",
          entity_id: "number.living_ca_se",
          value: 0,
          min_value: 0,
          max_value: 100,
          step: 1,
          unit: "m³/h",
        }),
        cross_air_extract_mode_supply_airflow: makeSettingField({
          key: "cross_air_extract_mode_supply_airflow",
          entity_id: "number.living_ca_es",
          value: 0,
          min_value: 0,
          max_value: 100,
          step: 1,
          unit: "m³/h",
        }),
        cross_air_extract_mode_extract_airflow: makeSettingField({
          key: "cross_air_extract_mode_extract_airflow",
          entity_id: "number.living_ca_ee",
          value: 50,
          min_value: 0,
          max_value: 100,
          step: 1,
          unit: "m³/h",
        }),
        standby_pause_time: makeSettingField({
          key: "standby_pause_time",
          entity_id: "number.living_st_pause",
          value: 60,
          min_value: 1,
          max_value: 255,
          step: 1,
          unit: "min",
        }),
        standby_sample_time: makeSettingField({
          key: "standby_sample_time",
          entity_id: "number.living_st_sample",
          value: 2, // legacy value below interactive write_min=5 (untouched must not block saves)
          min_value: 5,
          max_value: 255,
          step: 1,
          unit: "min",
        }),
        standby_sample_airflow: makeSettingField({
          key: "standby_sample_airflow",
          entity_id: "number.living_st_flow",
          value: 20,
          min_value: 10,
          max_value: 100,
          step: 1,
          unit: "m³/h",
        }),
        mode_led_on_time: makeSettingField({
          key: "mode_led_on_time",
          entity_id: "number.living_mode_led_on_time",
          value: 10,
          min_value: 0,
          max_value: 180,
          step: 1,
          unit: "s",
        }),
        status_led_on_time: makeSettingField({
          key: "status_led_on_time",
          entity_id: "number.living_status_led_on_time",
          value: 10,
          min_value: 0,
          max_value: 180,
          step: 1,
          unit: "s",
        }),
        two_sensor_voc_threshold: makeSettingField({
          key: "two_sensor_voc_threshold",
          entity_id: "number.living_voc_thresh",
          value: 1500,
          min_value: 0,
          max_value: 4000,
          step: 10,
          unit: "ppm",
        }),
        two_sensor_voc_min_supply_airflow: makeSettingField({
          key: "two_sensor_voc_min_supply_airflow",
          entity_id: "number.living_voc_min_sup",
          value: 10,
          min_value: 0,
          max_value: 100,
          step: 1,
          unit: "m³/h",
        }),
        two_sensor_voc_delay: makeSettingField({
          key: "two_sensor_voc_delay",
          entity_id: "number.living_voc_delay",
          value: 10,
          min_value: 0,
          max_value: 120,
          step: 1,
          unit: "min",
        }),
      },
      device_switches: {
        keypad_enabled: makeSwitchSettingField({
          key: "keypad_enabled",
          entity_id: "switch.living_keypad_enabled",
          value: true,
        }),
        standby_close_flaps: makeSwitchSettingField({
          key: "standby_close_flaps",
          entity_id: "switch.living_flaps",
          value: true,
        }),
        filter_buzzer_enabled: makeSwitchSettingField({
          key: "filter_buzzer_enabled",
          entity_id: "switch.living_buzzer",
          value: true,
        }),
        two_sensor_voc_enabled: makeSwitchSettingField({
          key: "two_sensor_voc_enabled",
          entity_id: "switch.living_voc_enabled",
          value: true,
        }),
      },
    });

    for (const [width, dark, rtl] of [
      [320, false, false],
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [840, false, false],
      [1280, false, false],
    ] as const) {
      const ctxLabel = `unit-settings@${width}${dark ? " dark" : ""}${rtl ? " rtl" : ""}`;
      await withMountedCard<MeltemUnitSettingsCard>(
        {
          tag: "mv-browser-unit-settings-card",
          width,
          height: 1600,
          dark,
          rtl,
          config: { unit: "slave_2", show_header: true },
          hass: makeBrowserHass(fullVocPayload),
          waitForSelector: ".us-disclosure-btn",
        },
        async ({ card, haCard, root, cardBg }) => {
          expect(requireEl(root, ".mv-card-title", ctxLabel).textContent?.trim()).toBe(
            "Geräteeinstellungen",
          );
          // Default collapsed: 5 active flat hairline sections + 1 disabled external footnote, zero mounted bodies/sliders/SVGs.
          const disclosures = requireAll<HTMLButtonElement>(
            root,
            ".us-disclosure-btn",
            ctxLabel,
            5,
          );
          expect(root.querySelectorAll(".us-disclosure-body")).toHaveLength(0);
          expect(root.querySelectorAll("mv-airflow-slider")).toHaveLength(0);
          expect(root.querySelectorAll(".us-curve-svg")).toHaveLength(0);
          assertNoOverflow(haCard, `${ctxLabel} collapsed`);

          // Flat hairline disclosure row sits directly on card surface (transparent background, zero nested box).
          expect(parseRgba(getComputedStyle(disclosures[0]).backgroundColor)[3]).toBe(0);

          // Expand all sections via toolbar button and verify zero horizontal overflow across all 5 expanded sections.
          requireEl<HTMLButtonElement>(root, '[data-action="toggle-all"]', ctxLabel).click();
          await card.updateComplete;
          requireAll(root, ".us-disclosure-body", ctxLabel, 5);
          requireAll(root, "mv-airflow-slider", ctxLabel, { min: 14 });
          const svgs = requireAll<SVGSVGElement>(root, ".us-curve-svg", ctxLabel, 2);
          for (const anim of root.getAnimations()) {
            anim.finish();
          }

          assertNoOverflow(haCard, `${ctxLabel} expanded`);
          expect(requireEl(root, ".us-temp-window", ctxLabel).getAttribute("dir")).toBe("ltr");
          for (const [idx, svg] of svgs.entries()) {
            assertCurveSvgLayout(svg, `${ctxLabel} svg#${idx}`, {
              expectedLevelCount: 2,
              minXLabels: idx === 0 ? 3 : 2,
              expectLiveDot: true,
            });
          }

          if (width === 1280) {
            // Desktop uses a single-setting-per-row layout: label + description on the left,
            // aligned control column on the right, with stacked intensive rows.
            const airflowField = requireEl(
              root,
              '[data-field-key="intensive_airflow"]',
              ctxLabel,
            ).getBoundingClientRect();
            const durationField = requireEl(
              root,
              '[data-field-key="intensive_duration"]',
              ctxLabel,
            ).getBoundingClientRect();
            expect(
              durationField.top,
              `${ctxLabel} intensive rows must stack one per row`,
            ).toBeGreaterThanOrEqual(airflowField.bottom - 1);

            const airflowCopy = requireEl(
              root,
              '[data-field-key="intensive_airflow"] .us-field-copy',
              ctxLabel,
            ).getBoundingClientRect();
            const airflowCtrl = requireEl(
              root,
              '[data-field-key="intensive_airflow"] .us-field-control',
              ctxLabel,
            ).getBoundingClientRect();
            expect(
              Math.abs(
                airflowCopy.top +
                  airflowCopy.height / 2 -
                  (airflowCtrl.top + airflowCtrl.height / 2),
              ),
              `${ctxLabel} slider title and control must align on one desktop row`,
            ).toBeLessThanOrEqual(8);

            const key1Slider = requireEl(
              root,
              '[data-field-key="keypad_low_airflow"] .us-slider-row',
              ctxLabel,
            ).getBoundingClientRect();
            const key2Slider = requireEl(
              root,
              '[data-field-key="keypad_medium_airflow"] .us-slider-row',
              ctxLabel,
            ).getBoundingClientRect();
            expect(
              Math.abs(key1Slider.left - key2Slider.left),
              `${ctxLabel} stacked slider tracks must share left alignment`,
            ).toBeLessThanOrEqual(1);
            expect(
              Math.abs(key1Slider.width - key2Slider.width),
              `${ctxLabel} stacked slider tracks must share width`,
            ).toBeLessThanOrEqual(1);

            const sliderPlus = requireEl(
              root,
              '[data-field-key="intensive_airflow"] .us-slider-row .us-step-btn:last-of-type',
              ctxLabel,
            ).getBoundingClientRect();
            const stepperPlus = requireEl(
              root,
              '[data-field-key="intensive_duration"] .us-stepper .us-step-btn:last-of-type',
              ctxLabel,
            ).getBoundingClientRect();
            expect(
              Math.abs(sliderPlus.right - stepperPlus.right),
              `${ctxLabel} slider and stepper '+' buttons must align on the same right edge`,
            ).toBeLessThanOrEqual(1);
          }

          // Touch target floor >= 24px on steppers, quick chips, switches, and inputs.
          assertTouchTargets(
            root,
            '.us-step-btn, .us-quick-chip, button[role="switch"], input.us-num-input',
            ctxLabel,
            20,
          );

          // Keyboard focus ring on .us-num-wrap.
          if (width === 840 && !dark) {
            const firstWrap = requireEl(root, ".us-num-wrap", ctxLabel);
            const firstInput = requireEl<HTMLInputElement>(
              firstWrap,
              "input.us-num-input",
              ctxLabel,
            );
            const firstMinus = requireEl<HTMLButtonElement>(
              requireClosest(firstWrap, ".us-stepper", ctxLabel),
              ".us-step-btn",
              ctxLabel,
            );
            firstMinus.focus();
            await userEvent.tab();
            expect(root.activeElement).toBe(firstInput);
            assertVisibleFocusRing(firstWrap, `${ctxLabel} .us-num-wrap`);
          }

          // WCAG 2.2 AA contrast on SVG labels, field labels, and switch controls in Light & Dark at 360px.
          if (width === 360 && !rtl) {
            const mode = dark ? "Dark" : "Light";
            const curveWrap = requireEl(root, ".us-curve-wrap", ctxLabel);
            const curveBg = resolveColorOver(getComputedStyle(curveWrap).backgroundColor, cardBg);
            const svgLabelFill = resolveColorOver(
              getComputedStyle(requireEl<SVGTextElement>(curveWrap, ".us-svg-label", ctxLabel))
                .fill,
              curveBg,
            );
            expect(
              contrastRatio(svgLabelFill, curveBg),
              `${mode} .us-svg-label`,
            ).toBeGreaterThanOrEqual(4.5);

            const fieldLabelFg = resolveColorOver(
              getComputedStyle(requireEl(root, ".us-field-label", ctxLabel)).color,
              cardBg,
            );
            expect(
              contrastRatio(fieldLabelFg, cardBg),
              `${mode} .us-field-label`,
            ).toBeGreaterThanOrEqual(4.5);
          }

          if (rtl) {
            const rtlExternalIcon = requireEl(
              root,
              '.us-ext-footnote-link ha-icon[icon="mdi:open-in-new"]',
              ctxLabel,
            );
            expect(getComputedStyle(rtlExternalIcon).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
          }
        },
      );
    }

    // Plain unit (ii_plain) renders cleanly without an empty state.
    const plainPayload = makeBrowserUnitSettingsPayload({
      profile_label: "M-WRG-II",
      supports_humidity_control: false,
      supports_co2_control: false,
      humidity_settings: [],
      co2_settings: [],
      device_settings: {
        keypad_low_airflow: makeSettingField({
          key: "keypad_low_airflow",
          entity_id: "number.plain_low",
          value: 10,
          min_value: 0,
          max_value: 100,
          step: 1,
          unit: "m³/h",
        }),
        intensive_airflow: makeSettingField({
          key: "intensive_airflow",
          entity_id: "number.plain_int",
          value: 80,
          min_value: 0,
          max_value: 100,
          step: 1,
          unit: "m³/h",
        }),
      },
      device_switches: {
        keypad_enabled: makeSwitchSettingField({
          key: "keypad_enabled",
          entity_id: "switch.living_keypad_enabled",
          value: true,
        }),
        standby_close_flaps: makeSwitchSettingField({
          key: "standby_close_flaps",
          entity_id: "switch.plain_flaps",
          value: true,
        }),
      },
    });
    await withMountedCard<MeltemUnitSettingsCard>(
      {
        tag: "mv-browser-unit-settings-card",
        width: 360,
        height: 900,
        config: { unit: "slave_3", show_header: true },
        hass: makeBrowserHass(plainPayload),
        waitForSelector: ".us-disclosure-btn",
      },
      ({ haCard, root }) => {
        expect(root.querySelector(".mv-empty-state")).toBeNull();
        requireAll(root, ".us-disclosure-btn", "ii_plain", 2);
        assertNoOverflow(haCard, "ii_plain@360");
      },
    );
  });

  it("meltem-unit-settings-card verifies dirty-only validation, WS_SET_UNIT_SETTINGS save, sequential Copy + Cancel, sync_selected_unit, and 230V reflow", async () => {
    const firstCopy = createDeferred<unknown>();
    const wsCalls: Array<Record<string, unknown>> = [];
    const basePayload = makeBrowserUnitSettingsPayload({
      language: "en",
      copy_targets: [
        makeUnitTarget({ key: "slave_3", name: "Bedroom", available: true }),
        makeUnitTarget({ key: "slave_4", name: "Office", available: true }),
      ],
      external_input_enabled: true,
      external_input_settings: [
        makeSettingField({
          key: "external_input_level",
          entity_id: "number.living_ext_level",
          enabled: true,
          value: 60,
          min_value: 10,
          max_value: 100,
          step: 10,
          unit: "%",
        }),
        makeSettingField({
          key: "external_input_on_delay",
          entity_id: "number.living_ext_delay",
          enabled: true,
          value: 5,
          min_value: 0,
          max_value: 240,
          step: 1,
          unit: "min",
        }),
        makeSettingField({
          key: "external_input_run_on",
          entity_id: "number.living_ext_run_on",
          enabled: true,
          value: 15,
          min_value: 0,
          max_value: 240,
          step: 1,
          unit: "min",
        }),
      ],
      device_settings: {
        keypad_low_airflow: makeSettingField({
          key: "keypad_low_airflow",
          entity_id: "number.living_low",
          value: 10,
          min_value: 0,
          max_value: 100,
          step: 1,
          unit: "m³/h",
        }),
        standby_sample_time: makeSettingField({
          key: "standby_sample_time",
          entity_id: "number.living_sample_time",
          value: 2, // untouched legacy value < write_min=5 must not block unrelated save!
          min_value: 5,
          max_value: 255,
          step: 1,
          unit: "min",
        }),
        temperature_program_min_supply_temp: makeSettingField({
          key: "temperature_program_min_supply_temp",
          entity_id: "number.living_temp_min",
          value: 3.0,
          min_value: 0,
          max_value: 50,
          step: 0.5,
          unit: "°C",
        }),
        temperature_program_max_supply_temp: makeSettingField({
          key: "temperature_program_max_supply_temp",
          entity_id: "number.living_temp_max",
          value: 30.0,
          min_value: 0,
          max_value: 50,
          step: 0.5,
          unit: "°C",
        }),
      },
      device_switches: {
        keypad_enabled: makeSwitchSettingField({
          key: "keypad_enabled",
          entity_id: "switch.living_keypad_enabled",
          value: true,
        }),
        standby_close_flaps: makeSwitchSettingField({
          key: "standby_close_flaps",
          entity_id: "switch.living_flaps",
          value: true,
        }),
      },
    });

    const subscribedUnits: string[] = [];
    const { hass, push } = makeSubHass(basePayload, {
      callWS: async (msg) => {
        wsCalls.push(msg);
        if (msg.type === WS_COMMANDS.setUnitSettings) {
          return { unit_key: "slave_2", applied: msg.settings };
        }
        if (msg.type === WS_COMMANDS.copyDeviceSettings) {
          if (wsCalls.filter((c) => c.type === WS_COMMANDS.copyDeviceSettings).length === 1) {
            return firstCopy.promise;
          }
          return { source_unit: "slave_2", results: [] };
        }
        return basePayload;
      },
    });
    const origSub = hass.connection!.subscribeMessage!;
    hass.connection!.subscribeMessage = async (cb, msg) => {
      if (typeof msg.unit === "string") subscribedUnits.push(msg.unit);
      return origSub(cb, msg);
    };

    await withMountedCard<MeltemUnitSettingsCard>(
      {
        tag: "mv-browser-unit-settings-card",
        width: 360,
        height: 1200,
        config: { unit: "slave_2", sync_selected_unit: true, language: "en" },
        hass,
        waitForSelector: ".us-disclosure-btn",
      },
      async ({ card, haCard, root }) => {
        const ctxLabel = "unit-settings-flows@360";

        // 1) All 5 sections (keypad, programs, standby, sensors, external_input) fit at 360px with zero overflow.
        requireEl<HTMLButtonElement>(
          root,
          '.us-disclosure-btn[data-section="external_input"]',
          ctxLabel,
        ).click();
        await card.updateComplete;
        assertNoOverflow(haCard, `${ctxLabel} external-input`);

        // 2) Dirty-only validation: editing keypad_low_airflow succeeds despite untouched standby_sample_time=2 (< min 5)!
        requireEl<HTMLButtonElement>(
          root,
          '.us-disclosure-btn[data-section="keypad"]',
          ctxLabel,
        ).click();
        await card.updateComplete;
        const lowField = requireEl(root, '[data-field-key="keypad_low_airflow"]', ctxLabel);
        const lowPlus = requireAll<HTMLButtonElement>(lowField, ".us-step-btn", ctxLabel, 2)[1];
        lowPlus.click();
        await card.updateComplete;

        const saveBar = requireEl(root, ".mv-confirm-bar", ctxLabel);
        const saveBtn = requireEl<HTMLButtonElement>(saveBar, ".mv-btn-primary", ctxLabel);
        expect(saveBtn.disabled).toBe(false);

        // 3) While dirty, DEVICE_CONFIG_SELECT_UNIT_EVENT without force is canceled via ev.preventDefault().
        const blockedEv = new CustomEvent<DeviceConfigSelectUnitDetail>(
          DEVICE_CONFIG_SELECT_UNIT_EVENT,
          { detail: { unitKey: "slave_3", entryId: "e1" }, cancelable: true },
        );
        window.dispatchEvent(blockedEv);
        expect(blockedEv.defaultPrevented).toBe(true);

        // 4) Clicking Save sends ONE canonical WS_COMMANDS.setUnitSettings call.
        saveBtn.click();
        await expect
          .poll(() => wsCalls.filter((c) => c.type === WS_COMMANDS.setUnitSettings).length)
          .toBe(1);
        expect(wsCalls.find((c) => c.type === WS_COMMANDS.setUnitSettings)).toMatchObject({
          type: WS_COMMANDS.setUnitSettings,
          unit: "slave_2",
          settings: { keypad_low_airflow: 11 },
        });

        // 5) Sequential Copy panel + Cancel aborts second target cleanly.
        requireEl<HTMLButtonElement>(root, '[data-action="copy"]', ctxLabel).click();
        await card.updateComplete;
        requireEl<HTMLButtonElement>(root, '[data-copy-target="slave_3"]', ctxLabel).click();
        requireEl<HTMLButtonElement>(root, '[data-copy-target="slave_4"]', ctxLabel).click();
        await card.updateComplete;
        requireEl<HTMLButtonElement>(root, "[data-copy-apply]", ctxLabel).click();
        await card.updateComplete;
        expect(requireEl(root, ".us-copy-progress", ctxLabel).textContent).toContain("1 of 2");
        requireEl<HTMLButtonElement>(root, "[data-copy-cancel]", ctxLabel).click();
        firstCopy.resolve({ source_unit: "slave_2", results: [] });
        await expect.poll(() => root.querySelector("[data-copy-cancel]")).toBeNull();
        expect(wsCalls.filter((c) => c.type === WS_COMMANDS.copyDeviceSettings)).toHaveLength(1);

        // 6) Make dirty again, then dispatch DEVICE_CONFIG_SELECT_UNIT_EVENT with force: true -> switches cleanly!
        lowPlus.click();
        await card.updateComplete;
        const forceEv = new CustomEvent<DeviceConfigSelectUnitDetail>(
          DEVICE_CONFIG_SELECT_UNIT_EVENT,
          { detail: { unitKey: "slave_3", entryId: "e1", force: true }, cancelable: true },
        );
        window.dispatchEvent(forceEv);
        expect(forceEv.defaultPrevented).toBe(false);
        await expect.poll(() => subscribedUnits.includes("slave_3")).toBe(true);
        push({ ...basePayload, unit_key: "slave_3", name: "Bedroom" });
        await card.updateComplete;
        expect(root.querySelector(".mv-confirm-bar")).toBeNull();

        // 7) Forced Colors stylesheet rules cover flat sections, switches, temperature window bar, copy panel, and inputs without transitions/animations.
        const forcedCss = Array.from(root.adoptedStyleSheets)
          .flatMap((sheet) => Array.from(sheet.cssRules))
          .filter(
            (rule): rule is CSSMediaRule =>
              rule instanceof CSSMediaRule && rule.conditionText.includes("forced-colors"),
          )
          .map((rule) => rule.cssText)
          .join("\n");
        expect(forcedCss).toContain(".us-flat-section");
        expect(forcedCss).toContain(".mv-switch");
        expect(forcedCss).toContain(".us-temp-bar");
        expect(forcedCss).toContain(".us-temp-fill");
        expect(forcedCss).toContain(".us-copy-panel");
        expect(forcedCss).toContain(".us-num-wrap");
        expect(forcedCss).not.toMatch(/\b(?:transition|animation)\s*:/i);
      },
    );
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
      const ctxLabel = `filters@${width}${dark ? " dark" : ""}${rtl ? " rtl" : ""}`;
      await withMountedCard<MeltemFilterMaintenanceCard>(
        {
          tag: "mv-browser-filter-maintenance-card",
          width,
          height: 900,
          dark,
          rtl,
          config: { show_header: true, room_navigation_enabled: true },
          hass: makeBrowserHass(sampleFilters),
          waitForSelector: ".fm-filter-list",
        },
        ({ haCard, root, cardBg }) => {
          assertNoOverflow(haCard, ctxLabel);
          const headerBadge = requireEl(root, ".mv-icon-badge.is-error", ctxLabel);
          expect(
            resolveColorOver(getComputedStyle(headerBadge).backgroundColor, cardBg),
          ).not.toEqual(cardBg);

          // Mixed profiles keep row profile tags visible at every viewport width
          const profileTags = requireAll(root, ".fm-profile-tag", ctxLabel, 2);
          for (const tag of profileTags) {
            expect(getComputedStyle(tag).display).not.toBe("none");
          }

          // Due row uses semantic error pill with 0% remaining-life bar; healthy row uses single-line readout and remaining-life bar (142/365 -> 39%)
          const dueStatus = requireEl(root, '.fm-filter-status[data-urgency="due"]', ctxLabel);
          expect(dueStatus.classList.contains("mv-chip")).toBe(true);
          expect(dueStatus.classList.contains("is-error")).toBe(true);
          const okStatus = requireEl(root, '.fm-filter-status[data-urgency="ok"]', ctxLabel);
          expect(okStatus.classList.contains("fm-status-readout")).toBe(true);
          expect(okStatus.classList.contains("mv-chip")).toBe(false);
          requireEl(okStatus, ".fm-status-primary", ctxLabel);
          requireEl(okStatus, ".fm-status-secondary", ctxLabel);

          const bars = requireAll(root, '.fm-bar-track[role="progressbar"]', ctxLabel, 2);
          expect(bars[0].getAttribute("aria-valuenow")).toBe("0");
          expect(bars[1].getAttribute("aria-valuenow")).toBe("39");

          if (width === 1280) {
            const filterTop = requireEl(root, ".fm-filter-top", ctxLabel);
            const nameBtn = requireEl(filterTop, ".fm-filter-name-btn", ctxLabel);
            const nameText = requireEl(nameBtn, ".fm-filter-name-text", ctxLabel);
            const drillIcon = requireEl(nameBtn, ".mv-drill-icon", ctxLabel);
            const statusChip = requireEl(filterTop, ".fm-filter-status", ctxLabel);
            expect(getComputedStyle(nameBtn).alignItems).toBe("center");
            const textMid = verticalMid(nameText.getBoundingClientRect());
            expect(
              Math.abs(textMid - verticalMid(drillIcon.getBoundingClientRect())),
            ).toBeLessThanOrEqual(2);
            expect(
              Math.abs(textMid - verticalMid(statusChip.getBoundingClientRect())),
            ).toBeLessThanOrEqual(2);
          }

          if (width === 360 && !dark && !rtl) {
            assertTouchTargets(
              root,
              "button.mv-chip, button.fm-status-readout, .fm-filter-name-btn, .fm-meta-link",
              ctxLabel,
              6,
            );
          }

          if (rtl) {
            const rtlDrillIcon = requireEl(
              root,
              '.fm-filter-name-btn .mv-drill-icon[icon="mdi:chevron-right"]',
              ctxLabel,
            );
            expect(getComputedStyle(rtlDrillIcon).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
          }

          // Progress track stays visibly delineated from the card surface in both Light & Dark themes
          const trackStyle = getComputedStyle(requireEl(root, ".fm-bar-track", ctxLabel));
          expect(resolveColorOver(trackStyle.backgroundColor, cardBg)).not.toEqual(cardBg);
        },
      );
    }

    // Uniform single-profile installations hide redundant per-row profile tags
    const uniformFilters = makeBrowserFilterPayload({
      filters: sampleFilters.filters.map((item) => ({ ...item, profile_label: "M-WRG-II (-FC)" })),
    });
    await withMountedCard<MeltemFilterMaintenanceCard>(
      {
        tag: "mv-browser-filter-maintenance-card",
        width: 360,
        height: 900,
        config: { show_header: true, room_navigation_enabled: true },
        hass: makeBrowserHass(uniformFilters),
        waitForSelector: ".fm-filter-list",
      },
      ({ haCard, root }) => {
        expect(root.querySelectorAll(".fm-profile-tag")).toHaveLength(0);
        assertNoOverflow(haCard, "filters uniform-profile@360");
      },
    );
  });

  it("meltem-filter-maintenance-card matches polymorphic link/button heights, wraps long names, and shows keyboard focus rings", async () => {
    const sampleFilters = makeBrowserFilterPayload();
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
      const ctxLabel = `filters edge@${width}`;
      const linkHeight = await withMountedCard<MeltemFilterMaintenanceCard, number>(
        {
          tag: "mv-browser-filter-maintenance-card",
          width,
          height: 900,
          config: { show_header: true, room_navigation_enabled: true },
          hass: makeBrowserHass(edgePayload),
          waitForSelector: "a.fm-filter-name-btn",
        },
        async ({ haCard, root }) => {
          assertNoOverflow(haCard, `${ctxLabel} link`);
          const cardRect = haCard.getBoundingClientRect();
          for (const row of requireAll(root, ".fm-filter-row", ctxLabel, 2)) {
            const nameEl = requireEl(row, ".fm-filter-name-btn", `${ctxLabel} row name`);
            const statusEl = requireEl(row, ".fm-filter-status", `${ctxLabel} row status`);
            assertNoOverflow(nameEl, `${ctxLabel} name`);
            assertNoOverflow(statusEl, `${ctxLabel} status`);
            for (const item of [nameEl, statusEl]) {
              const itemRect = item.getBoundingClientRect();
              expect(itemRect.left, `${ctxLabel} stays inside card left`).toBeGreaterThanOrEqual(
                cardRect.left - 0.5,
              );
              expect(itemRect.right, `${ctxLabel} stays inside card right`).toBeLessThanOrEqual(
                cardRect.right + 0.5,
              );
            }
          }

          const linkBtns = requireAll(root, "a.fm-filter-name-btn", ctxLabel, 2);
          const secondLink = linkBtns[1];
          const height = secondLink.getBoundingClientRect().height;
          expect(getComputedStyle(secondLink).boxSizing).toBe("border-box");
          expect(height).toBeGreaterThanOrEqual(28);

          // Mixed interactive hour link + static hour span share the same vertical center on 440px
          if (width === 440) {
            const metaLink = requireEl(root, ".fm-meta-link", ctxLabel);
            const metaSpan = requireEl(root, ".fm-meta-row .fm-meta-static", ctxLabel);
            expect(
              Math.abs(
                verticalMid(metaLink.getBoundingClientRect()) -
                  verticalMid(metaSpan.getBoundingClientRect()),
              ),
            ).toBeLessThanOrEqual(1);

            // Keyboard Tab produces a visible >= 2px focus ring on hour link, name link, and healthy status readout
            linkBtns[0].focus();
            await userEvent.tab();
            await userEvent.tab();
            const focusedMeta = root.activeElement;
            expect(focusedMeta).toBeInstanceOf(HTMLElement);
            if (!(focusedMeta instanceof HTMLElement)) {
              throw new Error(`${ctxLabel}: expected focused .fm-meta-link`);
            }
            expect(focusedMeta.classList.contains("fm-meta-link")).toBe(true);
            assertVisibleFocusRing(focusedMeta, `${ctxLabel} .fm-meta-link`);

            await userEvent.tab();
            expect(root.activeElement).toBe(secondLink);
            assertVisibleFocusRing(secondLink, `${ctxLabel} a.fm-filter-name-btn`);

            await userEvent.tab();
            const focusedReadout = requireEl(
              root,
              'button.fm-status-readout[data-urgency="ok"]',
              ctxLabel,
            );
            expect(root.activeElement).toBe(focusedReadout);
            assertVisibleFocusRing(focusedReadout, `${ctxLabel} button.fm-status-readout`);
          }

          return height;
        },
      );

      await withMountedCard<MeltemFilterMaintenanceCard>(
        {
          tag: "mv-browser-filter-maintenance-card",
          width,
          height: 900,
          config: { show_header: true, room_navigation_enabled: false },
          hass: makeBrowserHass(edgePayload),
          waitForSelector: "button.fm-filter-name-btn",
        },
        ({ haCard, root }) => {
          assertNoOverflow(haCard, `${ctxLabel} standalone`);
          const standaloneBtns = requireAll(root, "button.fm-filter-name-btn", ctxLabel, 2);
          const standaloneBtn = standaloneBtns[1];
          expect(getComputedStyle(standaloneBtn).boxSizing).toBe("border-box");
          expect(
            Math.abs(standaloneBtn.getBoundingClientRect().height - linkHeight),
          ).toBeLessThanOrEqual(0.5);
        },
      );
    }
  });

  it("meltem-system-health-card renders responsive grid columns, aligned KPIs, touch targets, and RTL arrow flip without overflow", async () => {
    const sampleHealth = makeBrowserHealthPayload();

    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [412, false, false],
      [760, false, false],
      [880, false, false],
      [880, false, true],
      [1280, false, false],
    ] as const) {
      const ctxLabel = `system-health@${width}${dark ? " dark" : ""}${rtl ? " rtl" : ""}`;
      await withMountedCard<MeltemSystemHealthCard>(
        {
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
        },
        async ({ card, haCard, root, cardBg }) => {
          const unitSummaries = requireAll<HTMLButtonElement>(
            root,
            ".sh-unit-summary",
            ctxLabel,
            2,
          );
          // Unhealthy unit is urgency-sorted first, auto-expanded on initial load, and shows its write-issue badge
          expect(requireEl(unitSummaries[0], ".sh-unit-name", ctxLabel).textContent?.trim()).toBe(
            "Badezimmer",
          );
          expect(unitSummaries[0].getAttribute("aria-expanded")).toBe("true");
          const unit0Badges = requireAll(unitSummaries[0], ".sh-unit-right .mv-chip", ctxLabel, {
            min: 2,
          }).map((chip) => chip.textContent?.trim());
          expect(unit0Badges).toContain("Schreibfehler");
          expect(requireEl(unitSummaries[1], ".sh-unit-name", ctxLabel).textContent?.trim()).toBe(
            "Wohnzimmer",
          );
          expect(unitSummaries[1].getAttribute("aria-expanded")).toBe("false");

          // Duplicate RF chips are omitted from unit details (RSSI/age live on .sh-unit-sub)
          expect(
            root.querySelector('#sh-unit-panel-slave_4 ha-icon[icon="mdi:signal-variant"]'),
          ).toBeNull();

          // Expand the healthy unit and open the reset confirm bar
          unitSummaries[1].click();
          requireEl<HTMLButtonElement>(root, ".sh-reset-trigger", ctxLabel).click();
          await card.updateComplete;
          expect(unitSummaries[1].getAttribute("aria-expanded")).toBe("true");
          const unitDetails = requireEl(root, "#sh-unit-panel-slave_2", ctxLabel);
          expect(getComputedStyle(unitDetails).animationName).toBe("mv-panel-in");
          for (const anim of unitDetails.getAnimations()) {
            anim.finish();
          }
          expect(getComputedStyle(unitDetails).transform).toBe("none");
          const resetConfirmBar = requireEl(root, "#sh-reset-confirm-bar", ctxLabel);
          expect(getComputedStyle(resetConfirmBar).animationName).toBe("mv-panel-in");
          for (const anim of resetConfirmBar.getAnimations()) {
            anim.finish();
          }
          expect(getComputedStyle(resetConfirmBar).transform).toBe("none");

          assertNoOverflow(haCard, ctxLabel);
          for (const el of requireAll(
            root,
            ".sh-unit-summary, .sh-group-row, .sh-write-row",
            ctxLabel,
            { min: 4 },
          )) {
            assertNoOverflow(el, `${ctxLabel} row`);
          }
          const headerBadge = requireEl(root, ".mv-icon-badge.is-warn", ctxLabel);
          expect(
            resolveColorOver(getComputedStyle(headerBadge).backgroundColor, cardBg),
          ).not.toEqual(cardBg);

          const openChevron = requireEl(root, ".mv-disclosure-btn .sh-chevron.open", ctxLabel);
          expect(openChevron.getBoundingClientRect().width).toBe(18);
          expect(openChevron.getBoundingClientRect().height).toBe(18);
          expect(getComputedStyle(openChevron).transform).toBe("matrix(-1, 0, 0, -1, 0, 0)");

          const shWrap = requireEl(root, ".sh-wrap", ctxLabel);
          const kpiGrid = requireEl(root, ".sh-kpi-grid", ctxLabel);
          // Uptime is combined into the Last Answer KPI tile rather than rendered as a separate chip
          const gwTiles = requireAll(kpiGrid, ".mv-kpi-tile", ctxLabel, 4);
          expect(requireEl(gwTiles[3], ".sh-kpi-sub", ctxLabel).textContent?.trim()).toContain(
            "14,2",
          );
          expect(
            root.querySelector('.sh-col-gateway ha-icon[icon="mdi:timer-outline"]'),
          ).toBeNull();

          const groupGrid = requireEl(root, ".sh-group-grid", ctxLabel);
          const cumGrid = requireEl(root, ".sh-cum-grid", ctxLabel);
          const shFooter = requireEl(root, ".sh-footer", ctxLabel);
          const linksFooter = requireEl(shFooter, ".sh-links-footer", ctxLabel);

          const reportTrigger = requireEl<HTMLButtonElement>(
            linksFooter,
            "button.sh-report-issue-trigger",
            `${ctxLabel} report issue trigger`,
          );
          expect(reportTrigger.getAttribute("aria-expanded")).toBe("false");
          expect(root.querySelector("#sh-issue-report-panel")).toBeNull();
          const triggerRect = reportTrigger.getBoundingClientRect();
          expect(
            triggerRect.width,
            `${ctxLabel} report trigger width >= 24px`,
          ).toBeGreaterThanOrEqual(24);
          expect(
            triggerRect.height,
            `${ctxLabel} report trigger height >= 24px`,
          ).toBeGreaterThanOrEqual(24);
          reportTrigger.click();
          await card.updateComplete;
          expect(reportTrigger.getAttribute("aria-expanded")).toBe("true");
          const reportPanel = requireEl(
            shFooter,
            "#sh-issue-report-panel",
            `${ctxLabel} report issue panel`,
          );
          const reportIssueLink = requireEl<HTMLAnchorElement>(
            reportPanel,
            "a.sh-report-issue-link",
            `${ctxLabel} report issue link`,
          );
          expect(reportIssueLink.getAttribute("target")).toBe("_blank");
          expect(reportIssueLink.getAttribute("rel")).toBe("noopener noreferrer");
          expect(reportIssueLink.getAttribute("href")).toMatch(/^https:\/\/github\.com\//);
          const reportRect = reportIssueLink.getBoundingClientRect();
          expect(reportRect.width, `${ctxLabel} report link width >= 24px`).toBeGreaterThanOrEqual(
            24,
          );
          expect(
            reportRect.height,
            `${ctxLabel} report link height >= 24px`,
          ).toBeGreaterThanOrEqual(24);
          assertNoOverflow(reportPanel, `${ctxLabel} report issue panel`);
          assertNoOverflow(reportIssueLink, `${ctxLabel} report issue link`);
          if (rtl) {
            const extIcon = requireEl(
              reportIssueLink,
              "ha-icon.mv-ext-link-icon",
              `${ctxLabel} report issue external icon`,
            );
            expect(getComputedStyle(extIcon).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
          }

          assertNoOverflow(shFooter, `${ctxLabel} footer`);
          expect(getComputedStyle(shFooter).borderTopWidth, `${ctxLabel} footer divider`).toBe(
            "1px",
          );
          expect(
            getComputedStyle(linksFooter).borderTopWidth,
            `${ctxLabel} quick links must not duplicate top divider`,
          ).toBe("0px");

          if (width === 760) {
            expect(getComputedStyle(shWrap).display).toBe("flex");
            expectGridColumns(kpiGrid, 4, `${ctxLabel} kpi`);
          }

          if (width === 880) {
            expectGridColumns(shWrap, 2, `${ctxLabel} wrap`);
            expectGridColumns(kpiGrid, 2, `${ctxLabel} kpi`);
            expectGridColumns(groupGrid, 1, `${ctxLabel} groups`);
            expectGridColumns(cumGrid, 2, `${ctxLabel} cumulative`);
            expect(
              Math.abs(
                shFooter.getBoundingClientRect().width - shWrap.getBoundingClientRect().width,
              ),
              `${ctxLabel} .sh-footer spans full 2-column grid`,
            ).toBeLessThanOrEqual(1);
            for (const tile of requireAll(root, ".mv-kpi-tile", ctxLabel, { min: 9 })) {
              assertNoOverflow(tile, `${ctxLabel} tile`);
            }
          }

          if (width === 1280) {
            expectGridColumns(shWrap, 2, `${ctxLabel} wrap`);
            expectGridColumns(kpiGrid, 4, `${ctxLabel} kpi`);
            expectGridColumns(groupGrid, 2, `${ctxLabel} groups`);
            expectGridColumns(cumGrid, 3, `${ctxLabel} cumulative`);
            expect(
              Math.abs(
                shFooter.getBoundingClientRect().width - shWrap.getBoundingClientRect().width,
              ),
              `${ctxLabel} .sh-footer spans full 2-column grid`,
            ).toBeLessThanOrEqual(1);

            const gwKpiVals = requireAll(kpiGrid, ".mv-kpi-val", ctxLabel, 4);
            const firstValTop = gwKpiVals[0].getBoundingClientRect().top;
            for (const valEl of gwKpiVals.slice(1)) {
              expect(Math.abs(valEl.getBoundingClientRect().top - firstValTop)).toBeLessThanOrEqual(
                2,
              );
            }

            const gwHeadChips = requireAll(root, ".sh-gateway-head-badges .mv-chip", ctxLabel, 2);
            expect(
              Math.abs(
                gwHeadChips[0].getBoundingClientRect().height -
                  gwHeadChips[1].getBoundingClientRect().height,
              ),
            ).toBeLessThanOrEqual(2);
          }

          if (width === 360 && !dark && !rtl) {
            assertTouchTargets(root, "button, a[href]", ctxLabel, 7);

            const cancelBtn = requireEl(root, ".sh-confirm-cancel", ctxLabel);
            const submitBtn = requireEl(root, ".sh-confirm-submit", ctxLabel);
            expect(resolveColorOver(getComputedStyle(cancelBtn).backgroundColor, cardBg)).toEqual(
              cardBg,
            );
            expect(
              resolveColorOver(getComputedStyle(submitBtn).backgroundColor, cardBg),
            ).not.toEqual(cardBg);

            const writesList = requireEl(root, ".sh-writes-list", ctxLabel);
            const writesHead = writesList.previousElementSibling;
            expect(writesHead).toBeInstanceOf(HTMLElement);
            if (!(writesHead instanceof HTMLElement)) {
              throw new Error(`${ctxLabel}: expected .sh-subhead before .sh-writes-list`);
            }
            expect(writesHead.classList.contains("sh-subhead")).toBe(true);
            expect(
              writesList.getBoundingClientRect().top - writesHead.getBoundingClientRect().bottom,
            ).toBeGreaterThanOrEqual(5);

            // Collapse the auto-expanded first unit so Tab moves directly to the second unit summary
            unitSummaries[0].click();
            await card.updateComplete;
            expect(unitSummaries[0].getAttribute("aria-expanded")).toBe("false");
            unitSummaries[0].focus();
            await userEvent.tab();
            expect(root.activeElement).toBe(unitSummaries[1]);
            assertVisibleFocusRing(unitSummaries[1], `${ctxLabel} .sh-unit-summary`, "-2px");

            // Focus ring on the last admin quick link (Report a problem) is visible.
            const adminQuickLinks = requireAll<HTMLAnchorElement>(
              linksFooter,
              "a[href]",
              ctxLabel,
              { min: 1 },
            );
            const lastQuickLink = adminQuickLinks.at(-1)!;
            lastQuickLink.focus();
            assertVisibleFocusRing(lastQuickLink, `${ctxLabel} .sh-links-footer a`);
          }

          if (rtl && width === 880) {
            const arrowIcon = requireEl(
              root,
              '.sh-detail-actions ha-icon[icon="mdi:arrow-right"]',
              ctxLabel,
            );
            expect(getComputedStyle(arrowIcon).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
          }
        },
      );
    }

    // Non-admin with disabled cumulative diagnostics omits self-test, report-issue, and footer completely.
    await withMountedCard<MeltemSystemHealthCard>(
      {
        tag: "mv-browser-system-health-card",
        width: 360,
        height: 1100,
        config: { show_header: true },
        hass: makeBrowserHass(
          makeBrowserHealthPayload({
            integration_url: null,
            repairs_url: null,
            issue_report_url: null,
            self_test: null,
            can_manage_gateway: false,
            pairing: null,
            gateway: { ...sampleHealth.gateway!, device_url: null },
            cumulative: makeSystemHealthCumulative({ any_enabled: false }),
          }),
        ),
        waitForSelector: ".sh-kpi-grid",
      },
      ({ haCard, root }) => {
        expect(root.querySelector(".sh-disclosure")).toBeNull();
        expect(root.querySelector(".sh-selftest-toggle")).toBeNull();
        expect(root.querySelector(".sh-report-issue-trigger")).toBeNull();
        expect(root.querySelector(".sh-report-issue-link")).toBeNull();
        expect(root.querySelector(".sh-footer")).toBeNull();
        assertNoOverflow(haCard, "system-health non-admin@360");
      },
    );

    // Support footer moved to meltem-integration-settings-card: verify LTR/RTL link geometry and show_support_links=false.
    for (const { width, rtl } of [
      { width: 360, rtl: false },
      { width: 880, rtl: false },
      { width: 360, rtl: true },
    ] as const) {
      const ctxLabel = `ig-support@${width}${rtl ? "-rtl" : ""}`;
      await withMountedCard<MeltemIntegrationSettingsCard>(
        {
          tag: "mv-browser-integration-settings-card",
          width,
          height: 900,
          rtl,
          config: { show_header: true, layout: width >= 740 ? "workspace" : "compact" },
          hass: makeBrowserHass(
            (msg) =>
              msg.type === WS_COMMANDS.deviceConfigHub
                ? makeBrowserDeviceConfigHubPayload({ language: "de" })
                : makeBrowserIntegrationSettingsPayload({ language: "de" }),
            "de",
          ),
          waitForSelector: ".ig-support-footer",
        },
        ({ haCard, root }) => {
          const supportFooter = requireEl(root, ".ig-support-footer", ctxLabel);
          assertNoOverflow(haCard, ctxLabel);
          assertNoOverflow(supportFooter, `${ctxLabel} footer`);
          expect(getComputedStyle(supportFooter).borderTopWidth, `${ctxLabel} divider`).toBe("1px");
          const extLinks = requireAll<HTMLAnchorElement>(
            supportFooter,
            "a.mv-ext-link",
            `${ctxLabel} support links`,
            2,
          );
          const supportPrefix = requireEl(supportFooter, ".ig-support-prefix", ctxLabel);
          const cardRect = haCard.getBoundingClientRect();
          const prefixRect = supportPrefix.getBoundingClientRect();
          const focusRingExtent = 3;
          const extRects: DOMRect[] = [];
          for (const [idx, link] of extLinks.entries()) {
            const linkLabel = `${ctxLabel} ext-link#${idx}`;
            const linkRect = link.getBoundingClientRect();
            extRects.push(linkRect);
            expect(linkRect.width, `${linkLabel} width >= 24px`).toBeGreaterThanOrEqual(24);
            expect(linkRect.height, `${linkLabel} height >= 24px`).toBeGreaterThanOrEqual(24);
            expect(linkRect.left - focusRingExtent).toBeGreaterThanOrEqual(cardRect.left - 0.5);
            expect(linkRect.right + focusRingExtent).toBeLessThanOrEqual(cardRect.right + 0.5);
            const textSpan = requireEl<HTMLSpanElement>(link, "span", linkLabel);
            const extIcon = requireEl<HTMLElement>(link, "ha-icon.mv-ext-link-icon", linkLabel);
            const spanRect = textSpan.getBoundingClientRect();
            const iconRect = extIcon.getBoundingClientRect();
            expect(iconRect.width, `${linkLabel} icon width`).toBe(12);
            expect(iconRect.height, `${linkLabel} icon height`).toBe(12);
            expect(
              Math.abs(verticalMid(spanRect) - verticalMid(iconRect)),
              `${linkLabel} vertical alignment <= 1.5px`,
            ).toBeLessThanOrEqual(1.5);
            if (rtl) {
              expect(iconRect.right).toBeLessThanOrEqual(spanRect.left + 0.5);
              expect(getComputedStyle(extIcon).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
            } else {
              expect(iconRect.left).toBeGreaterThanOrEqual(spanRect.right - 0.5);
            }
          }
          const [firstLinkRect, secondLinkRect] = extRects;
          const separatedHoriz = rtl
            ? secondLinkRect.right <= firstLinkRect.left - 0.5
            : secondLinkRect.left >= firstLinkRect.right - 0.5;
          const separatedVert = secondLinkRect.top >= firstLinkRect.bottom - 0.5;
          expect(separatedHoriz || separatedVert, `${ctxLabel} links separated`).toBe(true);
          if (firstLinkRect.top >= prefixRect.bottom - 0.5) {
            expect(firstLinkRect.top - prefixRect.bottom).toBeGreaterThanOrEqual(
              focusRingExtent - 0.5,
            );
          } else {
            const inlineGap = rtl
              ? prefixRect.left - firstLinkRect.right
              : firstLinkRect.left - prefixRect.right;
            expect(inlineGap).toBeGreaterThanOrEqual(focusRingExtent - 0.5);
          }
        },
      );
    }

    await withMountedCard<MeltemIntegrationSettingsCard>(
      {
        tag: "mv-browser-integration-settings-card",
        width: 360,
        height: 900,
        config: { show_header: true, show_support_links: false },
        hass: makeBrowserHass(makeBrowserIntegrationSettingsPayload({ language: "de" }), "de"),
        waitForSelector: ".ig-disclosure-btn",
      },
      ({ haCard, root }) => {
        expect(root.querySelector(".ig-support-footer")).toBeNull();
        assertNoOverflow(haCard, "ig show_support_links=false@360");
      },
    );
  });

  it("meltem-system-health-card handles long names, unsupported read groups, custom write keys, and 480px grid boundary cleanly", async () => {
    const sampleHealth = makeBrowserHealthPayload();
    const edgeHealth = makeBrowserHealthPayload({
      units: [
        {
          ...sampleHealth.units[1],
          name: "Hauswirtschaftsraum_Obergeschoss_Nordseite",
          read_groups: [
            makeSystemHealthReadGroup({
              group: "rf_last_seen",
              stale: null,
              consecutive_failures: 1,
              last_successful_read: null,
              last_attempt: "2026-12-22T19:59:30Z",
              last_error: "IllegalDataAddressException_RegisterBlock43000",
            }),
            sampleHealth.units[1].read_groups[0],
          ],
          recent_writes: [
            makeSystemHealthWriteItem({
              write_key: "control_setting:very_long_custom_register_identifier_without_spaces",
              status: "failed",
              last_error: "ModbusGatewayBusyError_RetryExhaustedAfter3Attempts",
            }),
          ],
          entities: {
            connectivity: "binary_sensor.bath_conn",
            last_successful_update: "sensor.bath_updated",
          },
        },
      ],
    });

    for (const width of [360, 528] as const) {
      const ctxLabel = `system-health edge@${width}`;
      await withMountedCard<MeltemSystemHealthCard>(
        {
          tag: "mv-browser-system-health-card",
          width,
          height: 1100,
          config: { show_header: true, room_navigation_enabled: true },
          hass: makeBrowserHass(edgeHealth),
          waitForSelector: ".sh-unit-summary",
        },
        async ({ card, haCard, root, cardBg }) => {
          // Faulted/offline unit is auto-expanded on initial load without requiring a click,
          // while its read groups stay collapsed behind the details toggle until expanded.
          const summaryBtn = requireEl<HTMLButtonElement>(root, ".sh-unit-summary", ctxLabel);
          expect(summaryBtn.getAttribute("aria-expanded")).toBe("true");
          const groupsToggle = requireEl<HTMLButtonElement>(root, ".sh-groups-toggle", ctxLabel);
          expect(groupsToggle.getAttribute("aria-expanded")).toBe("false");
          expect(root.querySelector(".sh-group-grid")).toBeNull();

          groupsToggle.click();
          await card.updateComplete;
          expect(groupsToggle.getAttribute("aria-expanded")).toBe("true");

          assertNoOverflow(haCard, ctxLabel);
          for (const el of requireAll(
            root,
            ".sh-unit-summary, .sh-group-row, .sh-write-row",
            ctxLabel,
            { min: 4 },
          )) {
            assertNoOverflow(el, `${ctxLabel} row`);
          }

          const groupGrid = requireEl(root, ".sh-group-grid", ctxLabel);
          expectGridColumns(groupGrid, width === 528 ? 2 : 1, `${ctxLabel} groups`);

          // Duplicate RF chips are omitted from details while neutral & error telemetry chips stay visually separated
          expect(
            root.querySelector('.sh-unit-details ha-icon[icon="mdi:signal-variant"]'),
          ).toBeNull();
          const neutralChip = requireEl(
            root,
            ".sh-unit-details > .sh-chip-row > .mv-chip:not(.is-error):not(.is-warn)",
            ctxLabel,
          );
          const errorChip = requireEl(
            root,
            ".sh-unit-details > .sh-chip-row > .mv-chip.is-error",
            ctxLabel,
          );
          expect(resolveColorOver(getComputedStyle(neutralChip).backgroundColor, cardBg)).toEqual(
            cardBg,
          );
          expect(resolveColorOver(getComputedStyle(errorChip).backgroundColor, cardBg)).not.toEqual(
            cardBg,
          );
        },
      );
    }

    // Verify empty recent_writes is omitted and .sh-groups-toggle chevron rotates cleanly on expand.
    const groupsHealth = makeBrowserHealthPayload({
      units: [
        {
          ...sampleHealth.units[0],
          recent_writes: [],
          read_groups: [
            makeSystemHealthReadGroup({ group: "flow", stale: false, consecutive_failures: 0 }),
            makeSystemHealthReadGroup({
              group: "temperature",
              stale: false,
              consecutive_failures: 0,
            }),
            makeSystemHealthReadGroup({
              group: "humidity",
              stale: false,
              consecutive_failures: 0,
            }),
            makeSystemHealthReadGroup({ group: "co2", stale: false, consecutive_failures: 0 }),
            makeSystemHealthReadGroup({ group: "filter", stale: false, consecutive_failures: 0 }),
          ],
        },
      ],
    });
    await withMountedCard<MeltemSystemHealthCard>(
      {
        tag: "mv-browser-system-health-card",
        width: 528,
        height: 900,
        config: { show_header: true },
        hass: makeBrowserHass(groupsHealth),
        waitForSelector: ".sh-unit-summary",
      },
      async ({ card, root }) => {
        const summaryBtn = requireEl<HTMLButtonElement>(
          root,
          ".sh-unit-summary",
          "sh-groups-toggle",
        );
        expect(summaryBtn.getAttribute("aria-expanded")).toBe("false");
        summaryBtn.click();
        await card.updateComplete;
        expect(root.querySelector(".sh-writes-list")).toBeNull();
        expect(root.querySelector(".sh-unit-details .sh-hint")).toBeNull();

        const toggleBtn = requireEl<HTMLButtonElement>(
          root,
          ".sh-groups-toggle",
          "sh-groups-toggle",
        );
        const chevron = requireEl(toggleBtn, ".mv-disclosure-chevron", "sh-groups-toggle");
        expect(chevron.getAttribute("icon")).toBe("mdi:chevron-down");
        expect(getComputedStyle(chevron).transform).toBe("none");

        toggleBtn.click();
        await card.updateComplete;
        for (const anim of chevron.getAnimations()) {
          anim.finish();
        }
        expect(getComputedStyle(chevron).transform).toBe("matrix(-1, 0, 0, -1, 0, 0)");
      },
    );
  });

  it("meltem-system-health-card renders unit self-test disclosure, WS trigger, running progress, and semantic results table without overflow at 360px and 412px", async () => {
    for (const width of [360, 412] as const) {
      const ctxLabel = `system-health selftest@${width}`;
      const wsCalls: Array<Record<string, unknown>> = [];
      const idlePayload = makeBrowserHealthPayload({
        self_test: makeSystemHealthSelfTest({
          status: "idle",
          can_run: true,
          units: [],
        }),
      });
      const { hass, push } = makeSubHass(idlePayload, {
        language: "de",
        callWS: async (msg) => {
          wsCalls.push({ ...msg });
          return { started: true };
        },
      });

      await withMountedCard<MeltemSystemHealthCard>(
        {
          tag: "mv-browser-system-health-card",
          width,
          height: 1400,
          config: { show_header: true, room_navigation_enabled: true },
          hass,
          waitForSelector: ".sh-selftest-toggle",
        },
        async ({ card, haCard, root }) => {
          // Starts collapsed when idle with no previous results
          const toggle = requireEl<HTMLButtonElement>(root, ".sh-selftest-toggle", ctxLabel);
          expect(toggle.getAttribute("aria-expanded")).toBe("false");
          expect(root.querySelector("#sh-selftest-panel")).toBeNull();
          assertNoOverflow(haCard, `${ctxLabel} collapsed`);

          // Expands on click and renders explicit <label for="sh-selftest-target"> + <select id="sh-selftest-target">
          toggle.click();
          await card.updateComplete;
          expect(toggle.getAttribute("aria-expanded")).toBe("true");
          const panel = requireEl(root, "#sh-selftest-panel", ctxLabel);
          const label = requireEl<HTMLLabelElement>(
            panel,
            'label.sh-selftest-label[for="sh-selftest-target"]',
            ctxLabel,
          );
          expect(label.textContent?.trim()).not.toBe("");
          const select = requireEl<HTMLSelectElement>(panel, "select#sh-selftest-target", ctxLabel);
          expect(select.options.length).toBeGreaterThanOrEqual(3);
          assertNoOverflow(haCard, `${ctxLabel} expanded idle`);

          // Select a single unit, verify 2-step confirmation bar, and confirm start_self_test WS call
          select.value = "slave_2";
          select.dispatchEvent(new Event("change", { bubbles: true }));
          await card.updateComplete;
          const startBtn = requireEl<HTMLButtonElement>(panel, ".sh-selftest-start", ctxLabel);
          expect(startBtn.disabled).toBe(false);
          startBtn.click();
          await card.updateComplete;
          expect(wsCalls).toEqual([]);
          const confirmBar = requireEl(panel, "#sh-selftest-confirm-bar", `${ctxLabel} confirm`);
          assertNoOverflow(haCard, `${ctxLabel} self-test confirm`);
          const confirmSubmit = requireEl<HTMLButtonElement>(
            confirmBar,
            ".sh-selftest-confirm-submit",
            `${ctxLabel} confirm submit`,
          );
          confirmSubmit.click();
          await card.updateComplete;
          expect(wsCalls).toContainEqual({
            type: "meltem_ventilation/start_self_test",
            entry_id: "e1",
            unit: "slave_2",
            language: "de",
          });

          // Running state renders <progress>, live status text, disabled target select, and cancel button
          push(
            makeBrowserHealthPayload({
              self_test: makeSystemHealthSelfTest({
                status: "running",
                can_run: false,
                started_at: "2026-12-22T19:59:40Z",
                current_room_key: "slave_2",
                current_step: "medium",
                completed_units: 0,
                total_units: 2,
                units: [],
              }),
            }),
          );
          await card.updateComplete;
          const progressEl = requireEl<HTMLProgressElement>(
            root,
            "progress.sh-selftest-progress",
            `${ctxLabel} running`,
          );
          expect(progressEl.max).toBe(6);
          expect(progressEl.value).toBe(2);
          const progressText = requireEl(
            root,
            '.sh-selftest-progress-text[role="status"]',
            `${ctxLabel} running`,
          );
          expect(progressText.textContent?.trim()).toContain("Wohnzimmer");
          expect(
            requireEl<HTMLSelectElement>(root, "select#sh-selftest-target", `${ctxLabel} running`)
              .disabled,
          ).toBe(true);
          const cancelBtn = requireEl<HTMLButtonElement>(
            root,
            ".sh-selftest-cancel",
            `${ctxLabel} running`,
          );
          expect(cancelBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
          assertNoOverflow(haCard, `${ctxLabel} running`);

          cancelBtn.click();
          await card.updateComplete;
          expect(wsCalls).toContainEqual({
            type: "meltem_ventilation/cancel_self_test",
            entry_id: "e1",
            language: "de",
          });

          // Completed results cover pass, warn, fail, skipped, and restore_failed states with zero horizontal overflow
          push(
            makeBrowserHealthPayload({
              self_test: makeSystemHealthSelfTest({
                status: "completed",
                can_run: true,
                started_at: "2026-12-22T19:58:00Z",
                finished_at: "2026-12-22T19:59:30Z",
                completed_units: 3,
                total_units: 3,
                units: [
                  makeSystemHealthSelfTestUnit({
                    name: "Wohnzimmer",
                    slave: 2,
                    verdict: "pass",
                    restored: true,
                    steps: [
                      makeSystemHealthSelfTestStep({
                        step: "low",
                        target_airflow: 20,
                        supply_measured: 20,
                        extract_measured: 21,
                        verdict: "pass",
                      }),
                      makeSystemHealthSelfTestStep({
                        step: "medium",
                        target_airflow: 50,
                        supply_measured: 50,
                        extract_measured: 49,
                        verdict: "pass",
                      }),
                      makeSystemHealthSelfTestStep({
                        step: "high",
                        target_airflow: 80,
                        supply_measured: 80,
                        extract_measured: 80,
                        verdict: "pass",
                      }),
                    ],
                  }),
                  makeSystemHealthSelfTestUnit({
                    name: "Badezimmer",
                    slave: 4,
                    verdict: "fail",
                    restored: false,
                    restore_error: "ModbusTimeoutError",
                    steps: [
                      makeSystemHealthSelfTestStep({
                        step: "low",
                        target_airflow: 20,
                        supply_measured: 21,
                        extract_measured: 20,
                        verdict: "pass",
                      }),
                      makeSystemHealthSelfTestStep({
                        step: "medium",
                        target_airflow: 50,
                        supply_measured: 41,
                        extract_measured: 49,
                        verdict: "warn",
                        detail: "tolerance_warning",
                      }),
                      makeSystemHealthSelfTestStep({
                        step: "high",
                        target_airflow: 80,
                        supply_measured: 32,
                        extract_measured: 78,
                        verdict: "fail",
                        detail: "tolerance_exceeded",
                      }),
                    ],
                  }),
                  makeSystemHealthSelfTestUnit({
                    name: "Schlafzimmer",
                    slave: 3,
                    verdict: "skipped",
                    restored: true,
                    skip_reason: "frost_protection_active",
                    steps: [],
                  }),
                ],
              }),
            }),
          );
          await card.updateComplete;

          const tables = requireAll<HTMLTableElement>(
            root,
            "table.sh-selftest-table",
            `${ctxLabel} results`,
            2,
          );
          for (const [idx, table] of tables.entries()) {
            expect(
              requireEl(
                table,
                "caption.mv-sr-only",
                `${ctxLabel} table#${idx}`,
              ).textContent?.trim(),
            ).not.toBe("");
            requireAll(table, 'thead th[scope="col"]', `${ctxLabel} table#${idx} headers`, 5);
            requireAll(table, "tbody tr", `${ctxLabel} table#${idx} rows`, 3);
            assertNoOverflow(table, `${ctxLabel} table#${idx}`);
          }
          expect(root.querySelector(".sh-selftest-reason")?.textContent?.trim()).not.toBe("");
          expect(root.querySelector(".sh-selftest-restore-err")?.textContent?.trim()).toContain(
            "ModbusTimeoutError",
          );
          expect(root.querySelector(".sh-selftest-issue-hint")).not.toBeNull();
          expect(root.querySelector(".sh-selftest-unit-badges .mv-chip.is-error")).not.toBeNull();
          expect(root.querySelector(".sh-selftest-unit-badges .mv-chip.is-muted")).not.toBeNull();
          expect(root.querySelector("table.sh-selftest-table .mv-chip.is-ok")).not.toBeNull();
          expect(root.querySelector("table.sh-selftest-table .mv-chip.is-warn")).not.toBeNull();
          expect(root.querySelector("table.sh-selftest-table .mv-chip.is-error")).not.toBeNull();

          assertNoOverflow(haCard, `${ctxLabel} completed`);
          assertNoOverflow(requireEl(root, "#sh-selftest-panel", ctxLabel), `${ctxLabel} panel`);
          for (const unitEl of requireAll(root, ".sh-selftest-unit", ctxLabel, 3)) {
            assertNoOverflow(unitEl, `${ctxLabel} unit card`);
          }
        },
      );
    }
  });

  it("meltem-system-health-card & <mv-pairing-dialog> pass Light/Dark WCAG 2.2 AA contrast, focus, 320px German reflow, RTL, and forced-colors", async () => {
    // 1. Light & Dark WCAG 2.2 AA contrast, native <dialog> focus & Escape, and 320px German reflow.
    for (const dark of [false, true] as const) {
      const themeLabel = dark ? "dark" : "light";
      const runningSnap = makeGatewayPairingPayload({
        status: "running",
        mode: "p2p",
        series_choice: "auto",
        current_pass: 1,
        total_passes: 2,
        slave: 5,
        started_at: "2026-12-30T12:00:00Z",
        expires_at_utc: "2026-12-30T12:00:45Z",
      });
      const awaitingSnap = makeGatewayPairingPayload({
        status: "awaiting_completion",
        mode: "p2p",
        series_choice: "m_wrg_ii",
        slave: 5,
        detected_series: "m_wrg_ii",
        sw_version: 2584,
        sw_build_date: "2023-10-18",
      });
      const baseGw = makeBrowserIntegrationSettingsPayload().gateway!;
      const { hass, push } = makeSubHass(
        makeBrowserIntegrationSettingsPayload({
          language: "de",
          can_manage: true,
          gateway: {
            ...baseGw,
            model_id: "BRDG-02EM23",
            sw_version: "65332",
            sw_build_date: "2023-10-18",
            clock_status: "tz_mismatch",
          },
          pairing: makeGatewayPairingPayload({ status: "idle" }),
        }),
        {
          language: "de",
          callWS: async (msg) => {
            if (msg.type === "meltem_ventilation/start_unit_pairing") return runningSnap;
            if (msg.type === "meltem_ventilation/cancel_unit_pairing") {
              return makeGatewayPairingPayload({ status: "cancelled", slave: 5 });
            }
            return { ok: true };
          },
        },
      );

      await withMountedCard<MeltemIntegrationSettingsCard>(
        {
          tag: "mv-browser-integration-settings-card",
          width: 320,
          height: 960,
          dark,
          config: { show_header: true, layout: "compact" },
          hass,
          waitForSelector: ".ig-disclosure-btn",
        },
        async ({ card, haCard, root, cardBg }) => {
          // Advanced & gateway disclosure starts collapsed; expanding reveals gateway hardware subtitle & controls.
          const advToggle = requireAll<HTMLButtonElement>(
            root,
            ".ig-disclosure-btn",
            themeLabel,
            4,
          )[3];
          expect(advToggle.getAttribute("aria-expanded")).toBe("false");
          assertNoOverflow(haCard, `ig-mgmt-collapsed-${themeLabel}@320`);

          advToggle.click();
          await card.updateComplete;
          expect(requireEl(root, ".ig-gw-hw-sub", themeLabel).textContent).toContain("BRDG-02EM23");
          const rebootBtn = requireEl<HTMLButtonElement>(
            root,
            '[data-action="reboot"]',
            themeLabel,
          );
          const rebootStyle = getComputedStyle(rebootBtn);
          const rebootBg = resolveColorOver(rebootStyle.backgroundColor, cardBg);
          const rebootFg = resolveColorOver(rebootStyle.color, rebootBg);
          expect(
            contrastRatio(rebootFg, rebootBg),
            `reboot button contrast (${themeLabel})`,
          ).toBeGreaterThanOrEqual(4.5);

          // Native Reboot confirmation <dialog> opens via showModal() with autofocus on Cancel and Escape closes it.
          rebootBtn.click();
          await card.updateComplete;
          const confirmDlg = requireEl<HTMLDialogElement>(
            root,
            "dialog.ig-confirm-dialog",
            themeLabel,
          );
          expect(confirmDlg.open).toBe(true);
          expect(confirmDlg.matches(":modal")).toBe(true);
          expect(root.activeElement).toBe(requireEl(root, ".ig-dialog-cancel", themeLabel));
          await userEvent.keyboard("{Escape}");
          await vi.waitFor(() => {
            expect(confirmDlg.open).toBe(false);
          });

          // Open lazy <mv-pairing-dialog> and verify 320px German 4-step reflow + contrast across Steps 1-4.
          requireEl<HTMLButtonElement>(root, ".ig-gw-pair-btn", themeLabel).click();
          await vi.waitFor(() => {
            expect(root.querySelector("mv-pairing-dialog")).not.toBeNull();
          });
          const pairingHost = requireEl<HTMLElement & { updateComplete: Promise<boolean> }>(
            root,
            "mv-pairing-dialog",
            themeLabel,
          );
          await pairingHost.updateComplete;
          const pRoot = requireShadow(pairingHost, `pairing-dialog-${themeLabel}`);
          const pDlg = requireEl<HTMLDialogElement>(pRoot, "dialog.mv-pd-dialog", themeLabel);
          expect(pDlg.open).toBe(true);
          expect(pDlg.matches(":modal")).toBe(true);
          assertNoOverflow(pDlg, `pairing-step1-${themeLabel}@320`);

          // At 320px viewport (dialog <= 380px container), ONLY compact stepper renders (zero duplicate stepper).
          expect(
            getComputedStyle(requireEl(pRoot, ".mv-pd-step-compact", themeLabel)).display,
            `compact stepper visible@320 (${themeLabel})`,
          ).toBe("flex");
          expect(
            getComputedStyle(requireEl(pRoot, ".mv-pd-stepper", themeLabel)).display,
            `full stepper hidden@320 (${themeLabel})`,
          ).toBe("none");

          // Surface & heading contrast >= 4.5:1 in both Light and Dark themes.
          const surface = requireEl(pRoot, ".mv-pd-surface", themeLabel);
          const surfaceBg = resolveColorOver(getComputedStyle(surface).backgroundColor, cardBg);
          const titleFg = resolveColorOver(
            getComputedStyle(requireEl(pRoot, ".mv-pd-title", themeLabel)).color,
            surfaceBg,
          );
          expect(
            contrastRatio(titleFg, surfaceBg),
            `pairing title contrast (${themeLabel})`,
          ).toBeGreaterThanOrEqual(4.5);

          // Code input has dir="ltr", receives initial Step 1 focus, and meets touch target floor >= 24px.
          const codeInput = requireEl<HTMLInputElement>(pRoot, "#mv-pd-code", themeLabel);
          expect(pRoot.activeElement).toBe(codeInput);
          expect(codeInput.getAttribute("dir")).toBe("ltr");
          expect(codeInput.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
          codeInput.value = "VMD-22RPS44?R0A1B2C";
          codeInput.dispatchEvent(new Event("input"));
          await pairingHost.updateComplete;

          // Step 2 (German power-cycle instructions) @ 320px: focuses primary Start button, zero overflow.
          requireEl<HTMLFormElement>(pRoot, "form", themeLabel).dispatchEvent(
            new Event("submit", { cancelable: true }),
          );
          await pairingHost.updateComplete;
          expect(pRoot.activeElement).toBe(
            requireEl(pRoot, ".mv-dialog-actions .mv-btn-primary", themeLabel),
          );
          assertNoOverflow(pDlg, `pairing-step2-${themeLabel}@320`);

          // Step 3 (Live binding with <progress>) @ 320px: focuses Minimize, Escape blocked with notice, zero overflow.
          requireEl<HTMLButtonElement>(
            pRoot,
            ".mv-dialog-actions .mv-btn-primary",
            themeLabel,
          ).click();
          await vi.waitFor(() => {
            expect(pRoot.querySelector("progress")).not.toBeNull();
          });
          await pairingHost.updateComplete;
          expect(pRoot.activeElement).toBe(
            requireEl(pRoot, '.mv-dialog-actions [data-action="minimize"]', themeLabel),
          );
          const cancelEv = new Event("cancel", { cancelable: true });
          pDlg.dispatchEvent(cancelEv);
          await pairingHost.updateComplete;
          expect(cancelEv.defaultPrevented).toBe(true);
          expect(requireEl(pRoot, "#mv-pd-active-notice", themeLabel).textContent?.trim()).not.toBe(
            "",
          );
          assertNoOverflow(pDlg, `pairing-step3-${themeLabel}@320`);

          // Step 4 (awaiting_completion) @ 320px: focuses #mv-pd-name, Undo contrast >= 4.5:1, zero overflow.
          push(
            makeBrowserIntegrationSettingsPayload({
              language: "de",
              can_manage: true,
              pairing: awaitingSnap,
            }),
          );
          await card.updateComplete;
          await pairingHost.updateComplete;
          await vi.waitFor(() => {
            expect(pRoot.querySelector("#mv-pd-name")).not.toBeNull();
          });
          expect(pRoot.activeElement).toBe(requireEl(pRoot, "#mv-pd-name", themeLabel));
          assertNoOverflow(pDlg, `pairing-step4-${themeLabel}@320`);
          const undoBtn = requireEl<HTMLButtonElement>(
            pRoot,
            ".mv-dialog-actions .mv-btn-secondary.is-danger",
            themeLabel,
          );
          const undoStyle = getComputedStyle(undoBtn);
          const undoBg = resolveColorOver(undoStyle.backgroundColor, surfaceBg);
          const undoFg = resolveColorOver(undoStyle.color, undoBg);
          expect(
            contrastRatio(undoFg, undoBg),
            `pairing undo button contrast (${themeLabel})`,
          ).toBeGreaterThanOrEqual(4.5);
        },
      );
    }

    // 2. RTL BiDi + forced-colors: active on <mv-pairing-dialog> and Day-1 empty-gateway onboarding in Settings workspace.
    await commands.setForcedColors("active");
    await withMountedCard<MeltemIntegrationSettingsCard>(
      {
        tag: "mv-browser-integration-settings-card",
        width: 360,
        height: 960,
        rtl: true,
        config: { show_header: true, layout: "workspace" },
        hass: makeBrowserHass(
          (msg) =>
            msg.type === WS_COMMANDS.deviceConfigHub
              ? makeBrowserDeviceConfigHubPayload({ language: "de", units: [] })
              : makeBrowserIntegrationSettingsPayload({
                  language: "de",
                  can_manage: true,
                  rooms: [],
                  pairing: makeGatewayPairingPayload({ status: "idle" }),
                }),
          "de",
        ),
        waitForSelector: '[data-action="pair-first"]',
      },
      async ({ haCard, root }) => {
        assertNoOverflow(haCard, "ig-empty-rtl-forced-colors@360");
        requireEl<HTMLButtonElement>(root, '[data-action="pair-first"]', "rtl-fc").click();
        await vi.waitFor(() => {
          expect(root.querySelector("mv-pairing-dialog")).not.toBeNull();
        });
        const pairingHost = requireEl<HTMLElement & { updateComplete: Promise<boolean> }>(
          root,
          "mv-pairing-dialog",
          "rtl-fc",
        );
        await pairingHost.updateComplete;
        const pRoot = requireShadow(pairingHost, "pairing-dialog-rtl-fc");
        const pDlg = requireEl<HTMLDialogElement>(pRoot, "dialog.mv-pd-dialog", "rtl-fc");
        expect(pDlg.open).toBe(true);
        // Code input MUST keep explicit dir="ltr" inside an RTL host.
        expect(
          requireEl<HTMLInputElement>(pRoot, "#mv-pd-code", "rtl-fc").getAttribute("dir"),
        ).toBe("ltr");
        // Forced-colors: compact step bar has explicit 1px border distinction.
        const stepBar = requireEl(pRoot, ".mv-pd-step-bar", "rtl-fc");
        expect(getComputedStyle(stepBar).borderTopWidth).toBe("1px");
        assertNoOverflow(pDlg, "pairing-rtl-forced-colors@360");
      },
    );
    await commands.setForcedColors("none");

    // 3. Failed unbind keeps confirm modal open with role="alert"; background pairing failure reopens on Step 3 with P2P Retry -> Step 1.
    const failedPairing = makeGatewayPairingPayload({
      status: "failed",
      mode: "p2p",
      series_choice: "auto",
      error_code: "power_cycle_retry_s",
      slave: 5,
      started_at: "2026-12-30T12:00:00Z",
      finished_at: "2026-12-30T12:00:30Z",
    });
    const { hass: errHass } = makeSubHass(
      makeBrowserIntegrationSettingsPayload({
        language: "en",
        can_manage: true,
        pairing: failedPairing,
      }),
      {
        language: "en",
        callWS: async (msg) => {
          if (msg.type === WS_COMMANDS.deviceConfigHub) {
            return makeBrowserDeviceConfigHubPayload({ language: "en" });
          }
          if (msg.type === "meltem_ventilation/unbind_unit") {
            throw new Error("Gateway busy during unbind");
          }
          return { ok: true };
        },
      },
    );
    await withMountedCard<MeltemIntegrationSettingsCard>(
      {
        tag: "mv-browser-integration-settings-card",
        width: 560,
        height: 960,
        config: { show_header: true, layout: "compact" },
        hass: errHass,
        waitForSelector: ".ig-disclosure-btn",
      },
      async ({ card, root }) => {
        // Expand Advanced & gateway -> expand Paired ventilation units -> trigger Unbind error inside confirm modal.
        requireAll<HTMLButtonElement>(root, ".ig-disclosure-btn", "unbind-err", 4)[3].click();
        await card.updateComplete;
        requireEl<HTMLButtonElement>(root, ".ig-paired-toggle", "unbind-err").click();
        await card.updateComplete;
        requireEl<HTMLButtonElement>(root, '[data-action="unbind"]', "unbind-err").click();
        await card.updateComplete;
        const confirmDlg = requireEl<HTMLDialogElement>(
          root,
          "dialog.ig-confirm-dialog",
          "unbind-err",
        );
        expect(confirmDlg.open).toBe(true);
        requireEl<HTMLButtonElement>(root, '[data-action="confirm-modal"]', "unbind-err").click();
        await vi.waitFor(() => {
          expect(confirmDlg.open).toBe(true);
          expect(
            requireEl(confirmDlg, '.ig-dialog-error[role="alert"] .mv-error-box', "unbind-err")
              .textContent,
          ).toContain("Gateway busy during unbind");
        });
        requireEl<HTMLButtonElement>(confirmDlg, ".ig-dialog-cancel", "unbind-err").click();
        await card.updateComplete;
        expect(confirmDlg.open).toBe(false);

        // Reopen pairing dialog on background P2P failure -> lands on Step 3 (wide stepper).
        requireEl<HTMLButtonElement>(root, ".ig-gw-pair-btn", "bg-fail").click();
        await vi.waitFor(() => {
          expect(root.querySelector("mv-pairing-dialog")).not.toBeNull();
        });
        const pairingHost = requireEl<HTMLElement & { updateComplete: Promise<boolean> }>(
          root,
          "mv-pairing-dialog",
          "bg-fail",
        );
        await pairingHost.updateComplete;
        const pRoot = requireShadow(pairingHost, "pairing-bg-fail");
        expect(getComputedStyle(requireEl(pRoot, ".mv-pd-stepper", "bg-fail")).display).toBe(
          "grid",
        );
        expect(getComputedStyle(requireEl(pRoot, ".mv-pd-step-compact", "bg-fail")).display).toBe(
          "none",
        );
        expect(pRoot.querySelectorAll(".mv-pd-step.is-done .mv-pd-step-check")).toHaveLength(2);
        expect(requireEl(pRoot, ".mv-alert-row", "bg-fail").textContent).toContain("M-WRG-S");

        // P2P retry without cached code routes cleanly to Step 1 with M-WRG-S retry guidance.
        requireEl<HTMLButtonElement>(pRoot, '[data-action="retry"]', "bg-fail").click();
        await pairingHost.updateComplete;
        expect(pRoot.querySelector("#mv-pd-code")).not.toBeNull();
        expect(requireEl(pRoot, ".mv-alert-row", "bg-fail").textContent).toContain(
          "Power-cycle M-WRG-S",
        );
      },
    );
  });

  it("clamps Schedule and Device Config Hub desktop popouts inside card and viewport bounds at 600px and 720px", async () => {
    const assertInsideBounds = (panel: HTMLElement, haCard: HTMLElement, label: string): void => {
      expect(getComputedStyle(panel).position, `${label} position`).toBe("absolute");
      const cardRect = haCard.getBoundingClientRect();
      const rect = panel.getBoundingClientRect();
      expect(rect.left, `${label} left >= card`).toBeGreaterThanOrEqual(cardRect.left - 0.5);
      expect(rect.right, `${label} right <= card`).toBeLessThanOrEqual(cardRect.right + 0.5);
      expect(rect.left, `${label} left >= viewport margin`).toBeGreaterThanOrEqual(7.5);
      expect(rect.right, `${label} right <= viewport margin`).toBeLessThanOrEqual(
        window.innerWidth - 7.5,
      );
      expect(rect.top, `${label} top >= HA topbar clearance`).toBeGreaterThanOrEqual(0);
    };

    for (const [width, hostWidth, rtl] of [
      [650, 634, false],
      [720, undefined, false],
      [650, 634, true],
    ] as const) {
      const tag = `schedule@${hostWidth ?? width}${rtl ? ":rtl" : ""}`;
      await withMountedCard<MeltemScheduleCard>(
        {
          tag: "mv-browser-schedule-card",
          width,
          hostWidth,
          height: 900,
          rtl,
          config: { unit: "slave_2", language: "de" },
          hass: makeBrowserHass(makeBrowserUnitSchedulePayload(), "de"),
          waitForSelector: ".sc-copy-btn",
        },
        async ({ card, haCard, root }) => {
          // Copy popout
          requireEl<HTMLButtonElement>(root, ".sc-copy-btn", tag).click();
          await card.updateComplete;
          assertInsideBounds(requireEl(root, ".sc-copy-panel", tag), haCard, `${tag} copy`);

          // Clear all confirm popout
          requireEl<HTMLButtonElement>(root, ".sc-clear-btn", tag).click();
          await card.updateComplete;
          assertInsideBounds(
            requireEl(root, '.sc-popout-anchor[data-menu="clear"] > .mv-confirm-bar', tag),
            haCard,
            `${tag} clear`,
          );

          // Day Add form popout stays inside card & viewport bounds and flips when headroom above is tight
          requireEl<HTMLButtonElement>(root, ".sc-day-add-btn", tag).click();
          await card.updateComplete;
          const dayForm = requireEl<HTMLElement>(root, "form.sc-form-panel", tag);
          assertInsideBounds(dayForm, haCard, `${tag} day-add`);
          expect(dayForm.getBoundingClientRect().top, `${tag} day-add top`).toBeGreaterThanOrEqual(
            63.5,
          );
          assertNoOverflow(haCard, tag);
        },
      );

      const hubTag = `hub@${hostWidth ?? width}${rtl ? ":rtl" : ""}`;
      await withMountedCard<MeltemDeviceConfigHubCard>(
        {
          tag: "mv-browser-device-config-hub-card",
          width,
          hostWidth,
          height: 900,
          rtl,
          config: { show_header: true, language: "de" },
          hass: makeBrowserHass(makeBrowserDeviceConfigHubPayload(), "de"),
          waitForSelector: ".dc-align-toggle",
        },
        async ({ card, haCard, root }) => {
          requireEl<HTMLButtonElement>(root, ".dc-align-toggle", hubTag).click();
          await card.updateComplete;
          assertInsideBounds(requireEl(root, ".dc-align-panel", hubTag), haCard, `${hubTag} align`);
          assertNoOverflow(haCard, hubTag);
        },
      );
    }
  });

  it("verifies integration settings physics preview, volumes-only grid collapse, filter hint, and 740px sidebar nav meta without clipping", async () => {
    const baseIg = makeBrowserIntegrationSettingsPayload();
    const volumesOnlyRooms = baseIg.rooms.map((room, idx) => ({
      ...room,
      has_humidity_sensor: false,
      surface_temperature_entity: null,
      volume_m3: idx === 0 ? 60 : 40,
    }));

    for (const lang of ["en", "de"] as const) {
      const ctxLabel = `ig-workspace-nav@${lang}@740`;
      const payload = makeBrowserIntegrationSettingsPayload({
        language: lang,
        filter_check_mode: "half_year",
        rooms: volumesOnlyRooms,
      });
      await withMountedCard<MeltemIntegrationSettingsCard>(
        {
          tag: "mv-browser-integration-settings-card",
          width: 740,
          height: 1100,
          config: { show_header: true, layout: "workspace", language: lang },
          hass: makeBrowserHass(
            (msg) =>
              msg.type === WS_COMMANDS.deviceConfigHub
                ? makeBrowserDeviceConfigHubPayload({ language: lang })
                : payload,
            lang,
          ),
          waitForSelector: ".ig-ws-sidebar",
        },
        async ({ card, haCard, root }) => {
          assertNoOverflow(haCard, ctxLabel);
          const sidebar = requireEl(root, ".ig-ws-sidebar", ctxLabel);
          assertNoOverflow(sidebar, `${ctxLabel} sidebar`);

          const navButtons = requireAll<HTMLButtonElement>(sidebar, ".ig-ws-nav-btn", ctxLabel, {
            min: 4,
          });
          for (const btn of navButtons) {
            assertNoOverflow(btn, `${ctxLabel} nav-btn`);
            const meta = btn.querySelector<HTMLElement>(".ig-ws-nav-meta");
            if (meta) {
              assertNoOverflow(meta, `${ctxLabel} nav-meta`);
            }
          }
          expect(navButtons[2].querySelector(".ig-ws-nav-meta")?.textContent?.trim()).toBe(
            lang === "de" ? "182\u00a0Tage" : "182 days",
          );

          // Switch to Physics: DIN 4-stage preview, volume total, and 1-column collapse when inner section pane <= 520px (32.5rem).
          navButtons[1].click();
          await card.updateComplete;
          assertNoOverflow(haCard, `${ctxLabel} physics`);
          const dinPreview = requireEl(root, ".ig-din-preview", `${ctxLabel} physics`);
          expect(dinPreview.textContent).toContain("FL");
          const expectedTotalM3 = volumesOnlyRooms.reduce((acc, r) => acc + (r.volume_m3 ?? 0), 0);
          expect(requireEl(root, ".ig-volume-total", `${ctxLabel} physics`).textContent).toContain(
            String(expectedTotalM3),
          );
          const physicsRows = requireAll(
            root,
            ".ig-room-physics-row.is-volumes-only",
            `${ctxLabel} physics`,
            volumesOnlyRooms.length,
          );
          expectGridColumns(physicsRows[0], 1, `${ctxLabel} volumes-only 464px section collapse`);
          expect(physicsRows[0].querySelectorAll(".ig-room-physics-cell")).toHaveLength(1);

          // Switch to Filters: inspection reminder hint renders cleanly.
          navButtons[2].click();
          await card.updateComplete;
          assertNoOverflow(haCard, `${ctxLabel} filters`);
          const filterHint = requireEl(root, '[id$="-filter-mode-hint"]', `${ctxLabel} filters`);
          expect(filterHint.textContent?.trim()).toContain("182");
        },
      );
    }

    // Wide workspace (>= 520px inner section pane) renders .ig-room-physics-row.is-volumes-only as 2 columns.
    await withMountedCard<MeltemIntegrationSettingsCard>(
      {
        tag: "mv-browser-integration-settings-card",
        width: 960,
        height: 1100,
        config: { show_header: true, layout: "workspace", language: "en" },
        hass: makeBrowserHass(
          (msg) =>
            msg.type === WS_COMMANDS.deviceConfigHub
              ? makeBrowserDeviceConfigHubPayload({ language: "en" })
              : makeBrowserIntegrationSettingsPayload({
                  language: "en",
                  rooms: volumesOnlyRooms,
                }),
          "en",
        ),
        waitForSelector: ".ig-ws-sidebar",
      },
      async ({ card, haCard, root }) => {
        const navButtons = requireAll<HTMLButtonElement>(
          requireEl(root, ".ig-ws-sidebar", "ig-workspace@960"),
          ".ig-ws-nav-btn",
          "ig-workspace@960",
          { min: 4 },
        );
        navButtons[1].click();
        await card.updateComplete;
        assertNoOverflow(haCard, "ig-workspace-physics@960");
        const row = requireEl(root, ".ig-room-physics-row.is-volumes-only", "ig-workspace@960");
        expectGridColumns(row, 2, "ig-workspace@960 volumes-only 2-column desktop");
      },
    );

    // Compact width <= 520px collapses .ig-room-physics-row.is-volumes-only cleanly to 1 column.
    await withMountedCard<MeltemIntegrationSettingsCard>(
      {
        tag: "mv-browser-integration-settings-card",
        width: 480,
        height: 1100,
        config: { show_header: true, layout: "compact", language: "en" },
        hass: makeBrowserHass(
          makeBrowserIntegrationSettingsPayload({
            language: "en",
            rooms: volumesOnlyRooms,
          }),
          "en",
        ),
        waitForSelector: ".ig-disclosure-btn",
      },
      async ({ card, haCard, root }) => {
        requireAll<HTMLButtonElement>(root, ".ig-disclosure-btn", "ig-compact@480", 4)[1].click();
        await card.updateComplete;
        assertNoOverflow(haCard, "ig-compact-physics@480");
        const row = requireEl(root, ".ig-room-physics-row.is-volumes-only", "ig-compact@480");
        expectGridColumns(row, 1, "ig-compact@480 volumes-only collapse");
      },
    );
  });

  it("verifies unit settings 230 V inline approx layout without collision across widths and inline confirmed write-check contrast in Light & Dark", async () => {
    const makeExtPayload = (confirmed: boolean) =>
      makeBrowserUnitSettingsPayload({
        language: "en",
        max_airflow: 100,
        external_input_enabled: true,
        external_input_settings: [
          makeSettingField({
            key: "external_input_level",
            entity_id: "number.living_ext_level",
            enabled: true,
            value: confirmed ? 60 : 50,
            min_value: 10,
            max_value: 100,
            step: 10,
            unit: "%",
            write_status: confirmed ? "confirmed" : null,
          }),
          makeSettingField({
            key: "external_input_on_delay",
            entity_id: "number.living_ext_delay",
            enabled: true,
            value: confirmed ? 1 : 0,
            min_value: 0,
            max_value: 240,
            step: 1,
            unit: "min",
            write_status: confirmed ? "confirmed" : null,
          }),
          makeSettingField({
            key: "external_input_run_on",
            entity_id: "number.living_ext_run_on",
            enabled: true,
            value: 15,
            min_value: 0,
            max_value: 240,
            step: 1,
            unit: "min",
          }),
        ],
      });

    for (const [width, dark] of [
      [320, false],
      [360, false],
      [560, false],
      [840, false],
      [1280, false],
      [840, true],
    ] as const) {
      const ctxLabel = `us-ext-confirm@${width}${dark ? "-dark" : ""}`;
      const { hass, push } = makeSubHass(makeExtPayload(false), { language: "en" });
      await withMountedCard<MeltemUnitSettingsCard>(
        {
          tag: "mv-browser-unit-settings-card",
          width,
          height: 900,
          dark,
          config: { unit: "slave_2", language: "en", active_section: "external_input" },
          hass,
          waitForSelector: ".us-ext-summary",
        },
        async ({ card, haCard, root, cardBg }) => {
          // Initial mount never flashes stale confirmation tags; push a fresh write confirmation transition.
          expect(root.querySelector(".us-write-tag.is-confirmed")).toBeNull();
          push(makeExtPayload(true));
          await card.updateComplete;
          for (const anim of root.getAnimations()) {
            anim.finish();
          }
          assertNoOverflow(haCard, ctxLabel);

          const levelField = requireEl(
            root,
            '[data-field-key="external_input_level"].has-inline-approx',
            ctxLabel,
          );
          expect(levelField.querySelector(".us-field-foot")).toBeNull();
          const valueWrap = requireEl(levelField, ".us-value-wrap", ctxLabel);
          const sliderRow = requireEl(levelField, ".us-slider-row", ctxLabel);
          const confirmedTag = requireEl(
            levelField,
            ".us-field-label-wrap .us-write-tag.is-confirmed",
            ctxLabel,
          );

          // On desktop (>= 600px card width so inner section >= 560px), valueWrap and sliderRow sit side-by-side without overlapping.
          if (width >= 840) {
            const valRect = valueWrap.getBoundingClientRect();
            const sliderRect = sliderRow.getBoundingClientRect();
            expect(
              valRect.right,
              `${ctxLabel} inline approx value must not collide with slider`,
            ).toBeLessThanOrEqual(sliderRect.left + 1);
          }

          // Stepper confirmed tag sits inline next to the label (not in .us-field-foot).
          const delayField = requireEl(
            root,
            '[data-field-key="external_input_on_delay"]',
            ctxLabel,
          );
          requireEl(delayField, ".us-field-label-wrap .us-write-tag.is-confirmed", ctxLabel);
          expect(delayField.querySelector(".us-field-foot .us-write-tag")).toBeNull();

          // Sequence summary and typed quick chips stay inside card bounds with >= 24px targets.
          const summary = requireEl(root, ".us-ext-summary", ctxLabel);
          assertNoOverflow(summary, `${ctxLabel} summary`);
          assertTouchTargets(root, ".us-quick-chip", ctxLabel, 6);

          // Confirmed icon meets >= 3:1 WCAG 2.2 SC 1.4.11 graphical contrast in Light & Dark.
          const tagColor = resolveColorOver(getComputedStyle(confirmedTag).color, cardBg);
          expect(
            contrastRatio(tagColor, cardBg),
            `${ctxLabel} confirmed check contrast`,
          ).toBeGreaterThanOrEqual(3.0);
        },
      );
    }
  });
});
