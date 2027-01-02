/**
 * Chromium browser accessibility suite: WCAG 2.1 AA contrast ratios across all
 * Meltem cards in Light and Dark Home Assistant themes.
 */

import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

import type { MeltemClimateChartCard } from "../../src/cards/climate_chart/climate-chart-card.ts";
import type { MeltemCrossVentilationCard } from "../../src/cards/cross_vent/cross-vent-card.ts";
import type { MeltemDeviceConfigHubCard } from "../../src/cards/device_config_hub/device-config-hub-card.ts";
import type { MeltemFilterMaintenanceCard } from "../../src/cards/filters/filter-maintenance-card.ts";
import type { MeltemHouseControlCard } from "../../src/cards/house/house-card.ts";
import type { MeltemIntegrationSettingsCard } from "../../src/cards/integration_settings/integration-settings-card.ts";
import type { MeltemRoomCard } from "../../src/cards/room/room-card.ts";
import type { MeltemScheduleCard } from "../../src/cards/schedule/schedule-card.ts";
import type { MeltemSystemHealthCard } from "../../src/cards/system_health/system-health-card.ts";
import type { MeltemUnitSettingsCard } from "../../src/cards/unit_settings/unit-settings-card.ts";
import type { MeltemAirflowSlider } from "../../src/components/airflow_slider.ts";
import {
  makeFilterHistoryEntry,
  makeFilterMaintenanceItem,
  makeFilterMaintenancePayload,
  makeFilterReferenceGuide,
  makeFilterReferenceItem,
  makeSettingField,
  makeSystemHealthCumulative,
  makeSystemHealthGateway,
  makeSystemHealthPayload,
  makeSystemHealthSelfTest,
  makeSystemHealthSelfTestStep,
  makeSystemHealthSelfTestUnit,
  makeSystemHealthUnit,
  makeVentilationConcept,
} from "../helpers/fixtures.ts";
import {
  assertBoxContrastAgainstBackdrop,
  assertCardTooltipClearance,
  assertPlaceholderContrast,
  assertTextContrast,
  assertVisibleBox,
  flushCssTransitions,
  queryRequired,
  renderedBackdrop,
  renderedBackground,
  renderedBorderColor,
  renderedForeground,
  resolveCssTokenRgba,
  WCAG_NON_TEXT_RATIO,
  withMountedCard,
} from "./a11y_contrast_helpers.ts";
import {
  compositeOver,
  contrastRatio,
  makeBrowserChartMeta,
  makeBrowserCrossVentPayload,
  makeBrowserDeviceConfigHubPayload,
  makeBrowserHass,
  makeBrowserHousePayload,
  makeBrowserIntegrationSettingsPayload,
  makeBrowserRoomPayload,
  makeBrowserUnitSchedulePayload,
  makeBrowserUnitSettingsPayload,
  type RgbColor,
  requireShadowRoot,
  setupBrowserSuite,
  TEST_NOW_MS,
} from "./browser_helpers.ts";

setupBrowserSuite();

describe("Meltem card WCAG 2.1 AA contrast in Light and Dark Home Assistant themes", () => {
  it("enforces WCAG 2.1 AA contrast ratios for control and settings cards in Light and Dark Home Assistant themes", async () => {
    const baseCrossVent = makeBrowserCrossVentPayload();
    const contrastCrossVentPayload = makeBrowserCrossVentPayload({
      language: "en",
      outdoor_air_temperature: 17.0,
      active_cross_ventilation: {
        active: true,
        supply_units: ["Wohnzimmer"],
        extract_units: ["Bad"],
        supply_flow: 40,
        extract_flow: 40,
      },
      units: baseCrossVent.units.map((u, idx) => ({
        ...u,
        extract_air_temperature: idx === 0 ? 25.5 : 21.5,
      })),
    });

    for (const dark of [false, true] as const) {
      const mode = dark ? "Dark" : "Light";

      // 1. Cross-vent card: primary CTA, switch ON & OFF track/thumb/label, tinted suggestion detail text
      await withMountedCard<MeltemCrossVentilationCard>(
        {
          tag: "mv-browser-cross-vent-card",
          width: 1280,
          hostWidth: 1080,
          dark,
          config: { show_header: true },
          hass: makeBrowserHass(contrastCrossVentPayload, "en"),
          waitForSelector: ".mv-cross-banner",
        },
        async (cv) => {
          const root = requireShadowRoot(cv.card, `${mode} cross_vent`);
          const primaryBtn = queryRequired<HTMLButtonElement>(
            root,
            ".mv-btn-primary",
            `${mode} cross_vent`,
          );
          expect(primaryBtn.disabled, `${mode} .mv-btn-primary must be enabled`).toBe(false);
          assertTextContrast(primaryBtn, cv.cardBg, `${mode} .mv-btn-primary text`, cv.haCard);
          assertBoxContrastAgainstBackdrop(
            primaryBtn,
            cv.cardBg,
            `${mode} .mv-btn-primary vs card`,
            cv.haCard,
          );

          const swWrap = queryRequired<HTMLElement>(
            root,
            ".mv-cv-balance-wrap.is-active",
            `${mode} cross_vent switch ON`,
          );
          const swBtn = queryRequired<HTMLButtonElement>(
            swWrap,
            ".mv-cv-balance-btn.is-active",
            `${mode} cross_vent switch ON btn`,
          );
          const swTrack = queryRequired(swBtn, ".mv-switch.is-compact", `${mode} switch track`);
          const swThumb = queryRequired(swBtn, ".mv-switch-thumb", `${mode} switch thumb`);
          const assertSwitchContrast = (stateLabel: string): void => {
            assertTextContrast(swBtn, cv.cardBg, `${mode} switch ${stateLabel} label`, cv.haCard);
            assertBoxContrastAgainstBackdrop(
              swTrack,
              cv.cardBg,
              `${mode} switch ${stateLabel} track vs btn`,
              cv.haCard,
            );
            assertBoxContrastAgainstBackdrop(
              swThumb,
              cv.cardBg,
              `${mode} switch ${stateLabel} thumb vs track`,
              cv.haCard,
            );
          };

          const onTrackRgb = renderedBackground(swTrack, cv.cardBg, cv.haCard);
          assertSwitchContrast("ON");

          // WCAG 1.4.11 applies to both active and inactive switch states
          swBtn.click();
          await cv.card.updateComplete;
          flushCssTransitions(swBtn);
          expect(swBtn.classList.contains("is-active"), `${mode} switch toggled OFF`).toBe(false);
          expect(swBtn.getAttribute("aria-checked"), `${mode} switch aria-checked OFF`).toBe(
            "false",
          );
          expect(
            renderedBackground(swTrack, cv.cardBg, cv.haCard),
            `${mode} switch track color must settle to OFF state`,
          ).not.toEqual(onTrackRgb);
          assertSwitchContrast("OFF");

          // Tinted suggestion button & detail text must always render and meet AA contrast
          const sugBtn = queryRequired(
            root,
            ".mv-cv-suggestion-btn",
            `${mode} cross_vent suggestion`,
          );
          const sugDetail = queryRequired(
            sugBtn,
            ".mv-cv-suggestion-detail",
            `${mode} cross_vent suggestion detail`,
          );
          assertTextContrast(sugDetail, cv.cardBg, `${mode} .mv-cv-suggestion-detail`, cv.haCard);

          // Cross-vent Iso Glass preview stage & aligned room chips meet WCAG AA contrast and >= 12px floor
          for (const sel of [
            ".mv-cv-stage-label.is-supply",
            ".mv-cv-stage-label.is-extract",
            ".mv-cv-stage-side.is-supply .mv-cv-stage-val",
            ".mv-cv-stage-side.is-extract .mv-cv-stage-val",
            ".mv-cv-stage .mv-hf-balance-pill",
            ".mv-cv-flow-pill.is-supply",
            ".mv-cv-flow-pill.is-extract",
          ]) {
            assertTextContrast(
              queryRequired(root, sel, `${mode} cross_vent preview`),
              cv.cardBg,
              `${mode} cross_vent ${sel}`,
              cv.haCard,
            );
          }

          // Favorite save-bar text input & ::placeholder contrast in Light & Dark themes
          queryRequired<HTMLButtonElement>(
            root,
            ".mv-cv-save-trigger",
            `${mode} cross_vent save trigger`,
          ).click();
          await cv.card.updateComplete;
          const saveInput = queryRequired<HTMLInputElement>(
            root,
            ".mv-cv-save-input",
            `${mode} cross_vent save input`,
          );
          saveInput.value = "";
          saveInput.dispatchEvent(new Event("input"));
          await cv.card.updateComplete;
          assertTextContrast(saveInput, cv.cardBg, `${mode} .mv-cv-save-input text`, cv.haCard);
          assertPlaceholderContrast(
            saveInput,
            cv.cardBg,
            `${mode} .mv-cv-save-input::placeholder`,
            cv.haCard,
          );
        },
      );

      // 1a-ii. Unit settings number input text & ::placeholder contrast in Light & Dark themes
      await withMountedCard<MeltemUnitSettingsCard>(
        {
          tag: "mv-browser-unit-settings-card",
          width: 1280,
          hostWidth: 520,
          dark,
          config: { unit: "slave_2", show_header: true, default_expand_curves: true },
          hass: makeBrowserHass(
            makeBrowserUnitSettingsPayload({
              language: "en",
              humidity_settings: [
                makeSettingField({
                  key: "humidity_starting_point",
                  entity_id: "number.living_h_start",
                  value: null,
                  min_value: 40,
                  max_value: 80,
                  step: 1,
                }),
                makeSettingField({
                  key: "humidity_min_level",
                  entity_id: "number.living_h_min",
                  value: 20,
                }),
              ],
            }),
            "en",
          ),
          waitForSelector: "input.us-num-input",
        },
        (us) => {
          const root = requireShadowRoot(us.card, `${mode} unit_settings`);
          for (const anim of root.getAnimations()) {
            anim.finish();
          }
          const numInput = queryRequired<HTMLInputElement>(
            root,
            "input.us-num-input",
            `${mode} unit_settings input`,
          );
          expect(numInput.disabled, `${mode} .us-num-input must be enabled`).toBe(false);
          assertTextContrast(numInput, us.cardBg, `${mode} .us-num-input text`, us.haCard);
          assertPlaceholderContrast(
            numInput,
            us.cardBg,
            `${mode} .us-num-input::placeholder`,
            us.haCard,
          );
        },
      );

      // 1b. Overview whole-house Iso Glass Stage readouts meet WCAG AA contrast & >= 12px floor
      await withMountedCard<MeltemHouseControlCard>(
        {
          tag: "mv-browser-house-card",
          width: 1280,
          hostWidth: 960,
          dark,
          config: { show_header: true },
          hass: makeBrowserHass(makeBrowserHousePayload({ language: "en" }), "en"),
          waitForSelector: ".mv-hf-balance-pill",
        },
        (house) => {
          const root = requireShadowRoot(house.card, `${mode} house`);
          for (const sel of [
            ".mv-flow-cell.is-supply .mv-flow-num",
            ".mv-flow-cell.is-extract .mv-flow-num",
            ".mv-flow-cell.is-supply .mv-flow-meta",
            ".mv-flow-cell.is-extract .mv-flow-meta",
            ".mv-hf-balance-pill",
          ]) {
            assertTextContrast(
              queryRequired(root, sel, `${mode} house strip`),
              house.cardBg,
              `${mode} house ${sel}`,
              house.haCard,
            );
          }
        },
      );

      // 1b-ii. House card expanded DIN 1946-6 ventilation concept section contrast in Light & Dark
      const baseHouseUnits = makeBrowserHousePayload().units;
      await withMountedCard<MeltemHouseControlCard>(
        {
          tag: "mv-browser-house-card",
          width: 1280,
          hostWidth: 960,
          dark,
          config: { show_header: true, room_navigation_enabled: true },
          hass: makeBrowserHass(
            makeBrowserHousePayload({
              language: "en",
              ventilation_concept: makeVentilationConcept({
                level_reached: "reduced",
                current_airflow_m3h: 96,
                nominal_coverage_pct: 79.9,
                moisture_protection_coverage_pct: 265.9,
                below_moisture_protection_hours: 14.5,
                under_ventilation_hint: true,
                area_outside_standard_range: true,
                total_room_volume_m3: 180,
                house_air_change_rate: 0.53,
                entity_id: "sensor.meltem_gateway_din_ventilation_coverage",
              }),
              units: baseHouseUnits.map((u, idx) => ({
                ...u,
                air_change_rate: idx === 0 ? 0.62 : idx === 1 ? 0.48 : 0.71,
                navigation_path: idx === 2 ? "" : u.navigation_path,
                air_change_rate_entity_id: idx === 2 ? null : `sensor.${u.key}_ach`,
              })),
            }),
            "en",
          ),
          waitForSelector: "button.hc-din-trigger",
        },
        async (houseDin) => {
          const root = requireShadowRoot(houseDin.card, `${mode} house DIN`);
          const trigger = queryRequired<HTMLButtonElement>(
            root,
            "button.hc-din-trigger",
            `${mode} house DIN`,
          );
          const dialog = queryRequired<HTMLDialogElement>(
            root,
            "dialog.hc-din-dialog",
            `${mode} house DIN`,
          );
          trigger.click();
          await houseDin.card.updateComplete;
          flushCssTransitions(dialog);
          for (const anim of dialog.getAnimations({ subtree: true })) {
            anim.finish();
          }

          for (const sel of [
            ".hc-din-dialog-title",
            ".hc-din-level-badge.is-info",
            ".hc-din-summary-cov",
            ".hc-din-body .mv-alert-row.sev-warning .mv-alert-row-title",
            ".hc-din-current-flow",
            ".hc-din-details-btn",
            '.hc-din-stage[data-stage="fl"] .hc-din-stage-code',
            '.hc-din-stage[data-stage="fl"] .hc-din-stage-val',
            '.hc-din-stage[data-stage="fl"] .hc-din-stage-name',
            ".hc-din-stage.is-current.tone-info .hc-din-stage-code",
            ".hc-din-stage.is-current.tone-info .hc-din-stage-val",
            ".hc-din-stage.is-current.tone-info .hc-din-stage-name",
            ".hc-din-ach-heading",
            ".hc-din-house-ach-text",
            "button.hc-din-ach-chip",
            ".hc-din-ach-chip.is-static",
            ".hc-din-source",
            ".hc-din-area-note",
            ".hc-din-disclaimer",
          ]) {
            assertTextContrast(
              queryRequired(dialog, sel, `${mode} house DIN`),
              houseDin.cardBg,
              `${mode} house DIN ${sel}`,
              houseDin.haCard,
            );
          }

          // Segmented DIN progress bar fill meets non-text contrast >= 3.0:1 against its recessed segment track
          const segFill = queryRequired(
            dialog,
            '.hc-din-seg[data-stage="fl"] .hc-din-seg-fill.tone-info',
            `${mode} house DIN seg fill`,
          );
          assertBoxContrastAgainstBackdrop(
            segFill,
            houseDin.cardBg,
            `${mode} house DIN .hc-din-seg-fill.tone-info`,
            houseDin.haCard,
          );

          // Non-text icons inside dialog header, under-ventilation warning, details button, active level check, and area note meet >= 3.0:1
          for (const [iconSel, containerSel] of [
            [".hc-din-title-icon", ".hc-din-dialog-surface"],
            [".hc-din-level-badge ha-icon", ".hc-din-level-badge"],
            [
              ".hc-din-body .mv-alert-row.sev-warning .mv-alert-row-icon",
              ".hc-din-body .mv-alert-row.sev-warning",
            ],
            [".hc-din-details-btn ha-icon", ".hc-din-details-btn"],
            [".hc-din-stage.is-current .hc-din-stage-check", ".hc-din-stage.is-current"],
            ["button.hc-din-ach-chip ha-icon", "button.hc-din-ach-chip"],
            [".hc-din-ach-chip.is-static ha-icon", ".hc-din-ach-chip.is-static"],
            [".hc-din-area-note ha-icon", ".hc-din-body"],
          ] as const) {
            const iconEl = queryRequired(dialog, iconSel, `${mode} house DIN icon`);
            const bgEl = queryRequired(dialog, containerSel, `${mode} house DIN bg`);
            expect(
              contrastRatio(
                renderedForeground(iconEl, houseDin.cardBg, houseDin.haCard),
                renderedBackground(bgEl, houseDin.cardBg, houseDin.haCard),
              ),
              `${mode} house DIN ${iconSel}`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          }
        },
      );

      // Verify semantic level tones (ok for nominal, warn for below_moisture_protection, neutral for moisture_protection) in Light & Dark
      for (const levelReached of [
        "nominal",
        "below_moisture_protection",
        "moisture_protection",
      ] as const) {
        await withMountedCard<MeltemHouseControlCard>(
          {
            tag: "mv-browser-house-card",
            width: 1280,
            hostWidth: 960,
            dark,
            config: { show_header: true },
            hass: makeBrowserHass(
              makeBrowserHousePayload({
                language: "en",
                ventilation_concept: makeVentilationConcept({
                  level_reached: levelReached,
                  current_airflow_m3h:
                    levelReached === "nominal"
                      ? 125
                      : levelReached === "moisture_protection"
                        ? 45
                        : 24,
                  nominal_coverage_pct:
                    levelReached === "nominal"
                      ? 104
                      : levelReached === "moisture_protection"
                        ? 37.4
                        : 20,
                  moisture_protection_coverage_pct:
                    levelReached === "nominal"
                      ? 346
                      : levelReached === "moisture_protection"
                        ? 125
                        : 66.5,
                  below_moisture_protection_hours:
                    levelReached === "below_moisture_protection" ? 18 : null,
                  under_ventilation_hint: levelReached === "below_moisture_protection",
                }),
              }),
              "en",
            ),
            waitForSelector: "button.hc-din-trigger",
          },
          async (houseTone) => {
            const root = requireShadowRoot(houseTone.card, `${mode} house DIN (${levelReached})`);
            const trigger = queryRequired<HTMLButtonElement>(
              root,
              "button.hc-din-trigger",
              `${mode} house DIN (${levelReached})`,
            );
            const dialog = queryRequired<HTMLDialogElement>(
              root,
              "dialog.hc-din-dialog",
              `${mode} house DIN (${levelReached})`,
            );
            trigger.click();
            await houseTone.card.updateComplete;
            flushCssTransitions(dialog);
            for (const anim of dialog.getAnimations({ subtree: true })) {
              anim.finish();
            }
            const badge = queryRequired(
              dialog,
              ".hc-din-level-badge",
              `${mode} house DIN (${levelReached}) badge`,
            );
            assertTextContrast(
              badge,
              houseTone.cardBg,
              `${mode} house DIN (${levelReached}) .hc-din-level-badge`,
              houseTone.haCard,
            );
            const badgeIcon = queryRequired(
              badge,
              "ha-icon",
              `${mode} house DIN (${levelReached}) badge icon`,
            );
            expect(
              contrastRatio(
                renderedForeground(badgeIcon, houseTone.cardBg, houseTone.haCard),
                renderedBackground(badge, houseTone.cardBg, houseTone.haCard),
              ),
              `${mode} house DIN (${levelReached}) .hc-din-level-badge icon`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

            if (levelReached === "nominal") {
              for (const sel of [
                ".hc-din-stage.is-current.tone-ok .hc-din-stage-code",
                ".hc-din-stage.is-current.tone-ok .hc-din-stage-val",
                ".hc-din-stage.is-current.tone-ok .hc-din-stage-name",
              ]) {
                assertTextContrast(
                  queryRequired(dialog, sel, `${mode} house DIN nominal`),
                  houseTone.cardBg,
                  `${mode} house DIN ${sel}`,
                  houseTone.haCard,
                );
              }
              assertBoxContrastAgainstBackdrop(
                queryRequired(
                  dialog,
                  '.hc-din-seg[data-stage="fl"] .hc-din-seg-fill.tone-ok',
                  `${mode} house DIN nominal seg fill`,
                ),
                houseTone.cardBg,
                `${mode} house DIN .hc-din-seg-fill.tone-ok`,
                houseTone.haCard,
              );
            } else if (levelReached === "below_moisture_protection") {
              assertBoxContrastAgainstBackdrop(
                queryRequired(
                  dialog,
                  '.hc-din-seg[data-stage="fl"] .hc-din-seg-fill.tone-warn',
                  `${mode} house DIN warn seg fill`,
                ),
                houseTone.cardBg,
                `${mode} house DIN .hc-din-seg-fill.tone-warn`,
                houseTone.haCard,
              );
            }
          },
        );
      }

      // 1c. Room card circular icon badge, header mode trigger, active toggles, and recessed airflow sliders
      await withMountedCard<MeltemRoomCard>(
        {
          tag: "mv-browser-room-card",
          width: 1280,
          hostWidth: 420,
          dark,
          config: { unit: "slave_2", layout: "full", show_header: true },
          hass: makeBrowserHass(
            makeBrowserRoomPayload({
              language: "en",
              write_status: null,
              alerts: [],
            }),
            "en",
          ),
          waitForSelector: ".mv-room-icon-badge",
        },
        async (room) => {
          const root = requireShadowRoot(room.card, `${mode} room`);
          const iconBadge = queryRequired(root, ".mv-room-icon-badge.is-fan", `${mode} room`);
          const rotorIcon = queryRequired(iconBadge, ".mv-fan-rotor", `${mode} room`);
          const badgeBg = renderedBackground(iconBadge, room.cardBg, room.haCard);
          const rotorFg = renderedForeground(rotorIcon, room.cardBg, room.haCard);
          expect(
            contrastRatio(rotorFg, badgeBg),
            `${mode} room .mv-room-icon-badge.is-fan icon vs badge`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

          const modeTrigger = queryRequired(root, ".mv-mode-trigger", `${mode} room`);
          assertTextContrast(
            modeTrigger,
            room.cardBg,
            `${mode} room .mv-mode-trigger`,
            room.haCard,
          );
          const modeIcon = queryRequired(modeTrigger, "ha-icon", `${mode} room`);
          expect(
            contrastRatio(
              renderedForeground(modeIcon, room.cardBg, room.haCard),
              renderedBackground(modeTrigger, room.cardBg, room.haCard),
            ),
            `${mode} room .mv-mode-trigger icon`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

          const powerBtn = queryRequired(root, ".mv-power-btn.is-on", `${mode} room`);
          const powerIcon = queryRequired(powerBtn, "ha-icon", `${mode} room`);
          expect(
            contrastRatio(
              renderedForeground(powerIcon, room.cardBg, room.haCard),
              renderedBackground(powerBtn, room.cardBg, room.haCard),
            ),
            `${mode} room .mv-power-btn.is-on icon`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

          const bracketNode = queryRequired(
            root,
            ".mv-coupling-bracket.is-linked .mv-coupling-bracket-node",
            `${mode} room coupling bracket`,
          );
          const bracketIcon = queryRequired(
            bracketNode,
            "ha-icon",
            `${mode} room coupling bracket icon`,
          );
          expect(
            contrastRatio(
              renderedForeground(bracketIcon, room.cardBg, room.haCard),
              renderedBackground(bracketNode, room.cardBg, room.haCard),
            ),
            `${mode} room .mv-coupling-bracket.is-linked icon`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

          const sliders = Array.from(
            root.querySelectorAll<MeltemAirflowSlider>("mv-airflow-slider"),
          );
          expect(sliders.length, `${mode} room sliders`).toBe(2);
          for (const [idx, slider] of sliders.entries()) {
            await slider.updateComplete;
            const sliderRoot = requireShadowRoot(slider, `${mode} room slider #${idx}`);
            const fill = queryRequired(sliderRoot, ".mv-fill", `${mode} room slider #${idx}`);
            const handle = queryRequired(sliderRoot, ".mv-handle", `${mode} room slider #${idx}`);
            assertBoxContrastAgainstBackdrop(
              fill,
              room.cardBg,
              `${mode} room slider #${idx} fill vs recessed track`,
              room.haCard,
            );
            const fillRgb = renderedBackground(fill, room.cardBg, room.haCard);
            const handleRgb = renderedBackground(handle, room.cardBg, room.haCard);
            expect(
              contrastRatio(handleRgb, fillRgb),
              `${mode} room slider #${idx} handle pill vs fill`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          }
        },
      );

      // 1c-ii. Room card inline dew point, humidity tinting, mold-risk (elevated, high, stopped-fan dashed warning) & labeled ACH chips in Light & Dark
      const baseRoomEntities = makeBrowserRoomPayload().entities;
      const roomAqEntities = {
        ...baseRoomEntities,
        humidity_extract_air: "sensor.living_rh",
        dew_point_extract_air: "sensor.living_dew_point",
        mold_risk: "sensor.living_mold_risk",
        air_change_rate: "sensor.living_ach",
      };
      for (const variant of [
        {
          label: "elevated",
          layout: "full" as const,
          chipSel: ".mv-mold-risk-wrap.mv-chip.is-warn.mv-mold-risk-chip",
          humidityToneSel: "button.mv-metric-item.is-warn",
          expectAch: true,
          expectDewPointSub: true,
          expectStoppedDashed: false,
          overrides: {
            humidity_extract_air: 66,
            dew_point_extract_air: 14.8,
            mold_risk: "elevated" as const,
            mold_risk_basis: "extract_air" as const,
            mold_risk_extract_air_moving: true,
            room_volume_m3: 48,
            air_change_rate: 0.62,
          },
        },
        {
          label: "high",
          layout: "full" as const,
          chipSel: ".mv-mold-risk-wrap.mv-chip.is-error.mv-mold-risk-chip",
          humidityToneSel: "button.mv-metric-item.is-error",
          expectAch: true,
          expectDewPointSub: true,
          expectStoppedDashed: false,
          overrides: {
            humidity_extract_air: 72,
            dew_point_extract_air: 16.2,
            mold_risk: "high" as const,
            mold_risk_basis: "surface_temperature" as const,
            mold_risk_surface_rh: 84,
            mold_risk_dew_point_margin_k: 1.4,
            mold_risk_extract_air_moving: true,
            room_volume_m3: 48,
            air_change_rate: 0.45,
          },
        },
        {
          label: "stopped-full",
          layout: "full" as const,
          chipSel: ".mv-mold-risk-wrap.mv-chip.is-warn.mv-mold-risk-chip.is-stopped",
          humidityToneSel: "button.mv-metric-item.is-warn",
          expectAch: false,
          expectDewPointSub: true,
          expectStoppedDashed: true,
          overrides: {
            operation_mode: "off",
            supply_level: 0,
            extract_level: 0,
            supply_measured: 0,
            extract_measured: 0,
            humidity_extract_air: 74,
            dew_point_extract_air: 16.5,
            mold_risk: "high" as const,
            mold_risk_basis: "extract_air" as const,
            mold_risk_extract_air_moving: false,
            room_volume_m3: 48,
            air_change_rate: 0,
          },
        },
        {
          label: "stopped-compact",
          layout: "compact" as const,
          chipSel: ".mv-mold-risk-wrap.mv-chip.is-warn.mv-mold-risk-chip.is-stopped",
          humidityToneSel: "button.mv-metric-item.is-warn",
          expectAch: false,
          expectDewPointSub: false,
          expectStoppedDashed: true,
          overrides: {
            operation_mode: "off",
            supply_level: 0,
            extract_level: 0,
            supply_measured: 0,
            extract_measured: 0,
            humidity_extract_air: 74,
            dew_point_extract_air: 16.5,
            mold_risk: "high" as const,
            mold_risk_basis: "extract_air" as const,
            mold_risk_extract_air_moving: false,
            room_volume_m3: 48,
            air_change_rate: 0,
          },
        },
      ] as const) {
        await withMountedCard<MeltemRoomCard>(
          {
            tag: "mv-browser-room-card",
            width: 1280,
            hostWidth: 420,
            dark,
            config: {
              unit: "slave_2",
              layout: variant.layout,
              show_header: true,
              show_kpis: true,
            },
            hass: makeBrowserHass(
              makeBrowserRoomPayload({
                language: "en",
                write_status: null,
                alerts: [],
                entities: roomAqEntities,
                ...variant.overrides,
              }),
              "en",
            ),
            waitForSelector: variant.chipSel,
          },
          async (roomAq) => {
            const root = requireShadowRoot(roomAq.card, `${mode} room ${variant.label}`);
            const moldChip = queryRequired(
              root,
              variant.chipSel,
              `${mode} room ${variant.label} mold chip`,
            );
            const moldVal = queryRequired(
              moldChip,
              ".mv-kpi-chip-val",
              `${mode} room ${variant.label} mold text`,
            );
            assertTextContrast(
              moldVal,
              roomAq.cardBg,
              `${mode} room ${variant.label} mold chip text`,
              roomAq.haCard,
            );
            const moldIcon = queryRequired(
              moldChip,
              "ha-icon",
              `${mode} room ${variant.label} mold icon`,
            );
            expect(
              contrastRatio(
                renderedForeground(moldIcon, roomAq.cardBg, roomAq.haCard),
                renderedBackground(moldChip, roomAq.cardBg, roomAq.haCard),
              ),
              `${mode} room ${variant.label} mold chip icon`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

            if (variant.expectStoppedDashed) {
              const moldStyle = getComputedStyle(moldChip);
              expect(moldStyle.borderTopStyle, `${mode} stopped mold dashed border`).toBe("dashed");
              const moldBorderRgb = renderedBorderColor(
                moldChip,
                moldStyle.borderTopColor,
                roomAq.cardBg,
                roomAq.haCard,
              );
              expect(
                contrastRatio(
                  moldBorderRgb,
                  renderedBackdrop(moldChip, roomAq.cardBg, roomAq.haCard),
                ),
                `${mode} room ${variant.label} stopped mold dashed border`,
              ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
            }

            // Tinted humidity KPI + inline touch-visible dew point (.mv-kpi-chip-sub in full layout)
            const humBtn = queryRequired(
              root,
              variant.humidityToneSel,
              `${mode} room ${variant.label} tinted humidity KPI`,
            );
            assertTextContrast(
              queryRequired(humBtn, ".mv-kpi-chip-val", `${mode} room ${variant.label} hum val`),
              roomAq.cardBg,
              `${mode} room ${variant.label} humidity value`,
              roomAq.haCard,
            );
            if (variant.expectDewPointSub) {
              const dewSub = queryRequired(
                humBtn,
                ".mv-kpi-chip-sub",
                `${mode} room ${variant.label} inline dew point`,
              );
              assertTextContrast(
                dewSub,
                roomAq.cardBg,
                `${mode} room ${variant.label} inline dew point`,
                roomAq.haCard,
              );
            }

            // Positive ACH renders inline in .mv-metrics-grid without a separate (?) tooltip, and is suppressed when stopped
            const achBtns = Array.from(
              root.querySelectorAll<HTMLButtonElement>(".mv-metrics-grid button.mv-metric-item"),
            ).filter((btn) => btn.textContent?.includes("h⁻¹"));
            if (variant.expectAch) {
              expect(achBtns, `${mode} room ${variant.label} ACH metric`).toHaveLength(1);
              const achChip = achBtns[0];
              assertTextContrast(
                queryRequired(achChip, ".mv-kpi-chip-label", `${mode} room ACH label`),
                roomAq.cardBg,
                `${mode} room ${variant.label} ACH label`,
                roomAq.haCard,
              );
              assertTextContrast(
                queryRequired(achChip, ".mv-kpi-chip-val", `${mode} room ACH val`),
                roomAq.cardBg,
                `${mode} room ${variant.label} ACH value`,
                roomAq.haCard,
              );
              const achIcon = queryRequired(achChip, "ha-icon", `${mode} room ACH icon`);
              expect(
                contrastRatio(
                  renderedForeground(achIcon, roomAq.cardBg, roomAq.haCard),
                  renderedBackground(achChip, roomAq.cardBg, roomAq.haCard),
                ),
                `${mode} room ${variant.label} ACH icon`,
              ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
            } else {
              expect(
                achBtns,
                `${mode} room ${variant.label} ACH suppressed when stopped`,
              ).toHaveLength(0);
            }

            if (!dark && variant.label === "elevated") {
              await assertCardTooltipClearance("room-mold-ach", roomAq.card, 2);
            }
          },
        );
      }

      // Tile layout humidity tinting contrast for elevated & high mold risk in Light & Dark
      for (const tileRisk of ["elevated", "high"] as const) {
        await withMountedCard<MeltemRoomCard>(
          {
            tag: "mv-browser-room-card",
            width: 412,
            hostWidth: 396,
            dark,
            config: {
              unit: "slave_2",
              layout: "tile",
              kpi_mode: "overview",
              show_header: true,
            },
            hass: makeBrowserHass(
              makeBrowserRoomPayload({
                language: "en",
                write_status: null,
                alerts: [],
                humidity_extract_air: tileRisk === "high" ? 73 : 66,
                mold_risk: tileRisk,
                mold_risk_extract_air_moving: true,
                entities: roomAqEntities,
              }),
              "en",
            ),
            waitForSelector: `.mv-tile-kpi-item.${tileRisk === "high" ? "is-error" : "is-warn"}`,
          },
          (roomTile) => {
            const root = requireShadowRoot(roomTile.card, `${mode} room tile ${tileRisk}`);
            const humTile = queryRequired(
              root,
              `.mv-tile-kpi-item.${tileRisk === "high" ? "is-error" : "is-warn"}`,
              `${mode} room tile ${tileRisk} humidity`,
            );
            assertTextContrast(
              queryRequired(humTile, ".mv-kpi-chip-val", `${mode} room tile hum val`),
              roomTile.cardBg,
              `${mode} room tile ${tileRisk} humidity value`,
              roomTile.haCard,
            );
            const humIcon = queryRequired(humTile, "ha-icon", `${mode} room tile hum icon`);
            expect(
              contrastRatio(
                renderedForeground(humIcon, roomTile.cardBg, roomTile.haCard),
                renderedBackground(humTile, roomTile.cardBg, roomTile.haCard),
              ),
              `${mode} room tile ${tileRisk} humidity icon`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          },
        );
      }
    }
  });

  it("enforces WCAG 2.1 AA contrast ratios for telemetry, maintenance, schedule, and admin cards in Light and Dark Home Assistant themes", async () => {
    const contrastFilterPayload = makeFilterMaintenancePayload({
      can_manage: true,
      reference_guides: [
        makeFilterReferenceGuide(),
        makeFilterReferenceGuide({
          series: "m_wrg_s",
          series_label: "M-WRG-S",
          recommended_kit_articles: "200095",
          heat_exchanger_vacuum_allowed: false,
          flaps_block_when_powered: true,
          legacy_soiling_monitor_possible: true,
          filters: [
            makeFilterReferenceItem({
              article_number: "200095",
              filter_type: "M-WRG-F",
              position: "both",
              filter_class: "ISO Coarse 60% (G4)",
              standard: true,
              end_disc_color: null,
              note_key: "s_standard_both",
            }),
          ],
        }),
      ],
      filters: [
        makeFilterMaintenanceItem({
          unit_key: "slave_4",
          name: "Bathroom",
          profile_label: "M-WRG-S (-F)",
          filter_change_due: true,
          days_until_filter_change: 0,
          navigation_path: "room-slave-4",
        }),
        makeFilterMaintenanceItem({
          unit_key: "slave_2",
          name: "Living",
          days_until_filter_change: 18,
          operating_hours: 1200,
          fan_motor_hours: 1100,
          operating_hours_entity_id: "sensor.h1",
          check_acknowledged: true,
          check_recommended: false,
          last_changed_at: "2026-06-15T10:00:00+00:00",
          last_change_entity_id: "sensor.living_last_change",
        }),
        makeFilterMaintenanceItem({
          unit_key: "slave_3",
          name: "Bedroom",
          profile_label: "M-WRG-II (-F)",
          days_until_filter_change: 140,
          check_recommended: true,
          check_acknowledged: false,
          heating_season_hint: true,
          history: [
            makeFilterHistoryEntry({
              changed_at: "2026-06-15T10:00:00+00:00",
              previous_remaining_days: 12,
              new_remaining_days: 365,
            }),
            makeFilterHistoryEntry({
              changed_at: "2025-06-10T09:00:00+00:00",
              previous_remaining_days: 5,
              new_remaining_days: 365,
            }),
          ],
          navigation_path: "room-slave-3",
        }),
      ],
    });
    const contrastHealthPayload = makeSystemHealthPayload({
      gateway: makeSystemHealthGateway({
        available_unit_count: 1,
        reported_device_count: 3,
        request_success_rate: 92,
        uptime_days: 5,
        last_job_error: "Timeout on slave 3",
        entities: {},
      }),
      units: [
        makeSystemHealthUnit({
          key: "slave_2",
          name: "Living",
          data_health_stale: true,
          read_groups: [],
          recent_writes: [],
          entities: {},
        }),
        makeSystemHealthUnit({
          key: "slave_3",
          name: "Bedroom",
          slave: 3,
          data_health_stale: false,
          read_groups: [],
          recent_writes: [],
          entities: {},
        }),
        makeSystemHealthUnit({
          key: "slave_4",
          name: "Bathroom",
          slave: 4,
          available: false,
          connectivity: false,
          read_groups: [],
          recent_writes: [],
          entities: {},
        }),
      ],
      cumulative: makeSystemHealthCumulative(),
      self_test: makeSystemHealthSelfTest({
        status: "completed",
        can_run: true,
        started_at: "2026-12-22T19:58:00Z",
        finished_at: "2026-12-22T19:59:30Z",
        completed_units: 3,
        total_units: 3,
        units: [
          makeSystemHealthSelfTestUnit({
            name: "Living",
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
            ],
          }),
          makeSystemHealthSelfTestUnit({
            name: "Bathroom",
            slave: 4,
            verdict: "fail",
            restored: false,
            restore_error: "ModbusTimeoutError",
            steps: [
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
                supply_measured: 30,
                extract_measured: 78,
                verdict: "fail",
                detail: "tolerance_exceeded",
              }),
            ],
          }),
          makeSystemHealthSelfTestUnit({
            name: "Bedroom",
            slave: 3,
            verdict: "skipped",
            restored: true,
            skip_reason: "frost_protection_active",
            steps: [],
          }),
        ],
      }),
    });
    const contrastRunningHealthPayload = makeSystemHealthPayload({
      gateway: contrastHealthPayload.gateway,
      units: contrastHealthPayload.units,
      cumulative: makeSystemHealthCumulative(),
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
    });
    const contrastChartMeta = makeBrowserChartMeta({
      language: "en",
      name: "Living",
      humidity_starting_point: 55,
      co2_starting_point: 900,
      entities: { extract_air_temperature: "sensor.living_t" },
      live: { extract_air_temperature: 21.8 },
      available_units: [],
    });
    const contrastChartHistory = {
      "sensor.living_t": [
        { s: "21.4", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
        { s: "21.8", lu: TEST_NOW_MS / 1000 },
      ],
    };

    for (const dark of [false, true] as const) {
      const mode = dark ? "Dark" : "Light";

      // 2. Filter maintenance remaining-life bars, single-line header, meta row, inline history, shared check banner, heating-season tip, and tabbed Meltem reference guide
      await withMountedCard<MeltemFilterMaintenanceCard>(
        {
          tag: "mv-browser-filter-maintenance-card",
          width: 1280,
          height: 1800,
          hostWidth: 520,
          dark,
          config: { show_header: true },
          hass: makeBrowserHass(contrastFilterPayload, "en"),
          waitForSelector: ".fm-check-banner",
        },
        async (fm) => {
          const root = requireShadowRoot(fm.card, `${mode} filter_maintenance`);
          for (const urgency of ["due", "soon", "ok"] as const) {
            const fill = queryRequired(
              root,
              `.fm-bar-fill.${urgency}`,
              `${mode} filter_maintenance`,
            );
            assertBoxContrastAgainstBackdrop(
              fill,
              fm.cardBg,
              `${mode} .fm-bar-fill.${urgency}`,
              fm.haCard,
            );
          }
          for (const selector of [
            ".fm-filter-name-btn",
            ".fm-status-primary",
            ".fm-status-secondary",
            ".fm-profile-tag",
            ".fm-meta-link",
            ".fm-checked-pill",
            ".fm-history-toggle",
            ".fm-check-banner-label",
            ".fm-ack-btn",
            ".fm-season-tip",
            ".fm-guide-trigger",
          ] as const) {
            const el = queryRequired(root, selector, `${mode} filter_maintenance`);
            assertTextContrast(el, fm.cardBg, `${mode} ${selector}`, fm.haCard);
          }

          // Icons inside check banner, ack button, checked pill, season tip, and guide trigger >= 3.0:1
          for (const [containerSel, iconSel] of [
            [".fm-check-banner", ".fm-check-banner-icon"],
            [".fm-ack-btn", "ha-icon"],
            [".fm-checked-pill", "ha-icon"],
            [".fm-season-tip", "ha-icon"],
            [".fm-guide-trigger", ".fm-guide-icon"],
          ] as const) {
            const container = queryRequired(root, containerSel, `${mode} filter_maintenance`);
            const icon = queryRequired(container, iconSel, `${mode} filter_maintenance`);
            expect(
              contrastRatio(
                renderedForeground(icon, fm.cardBg, fm.haCard),
                renderedBackground(container, fm.cardBg, fm.haCard),
              ),
              `${mode} ${containerSel} ${iconSel}`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          }

          // Expand inline history panel (shown only when history.length >= 2) and verify contrast
          const historyToggle = queryRequired<HTMLButtonElement>(
            root,
            "button.fm-history-toggle",
            `${mode} filter_maintenance history toggle`,
          );
          historyToggle.click();
          await fm.card.updateComplete;
          const historyPanel = queryRequired(
            root,
            ".fm-history-panel",
            `${mode} filter_maintenance history panel`,
          );
          assertTextContrast(
            historyToggle,
            fm.cardBg,
            `${mode} .fm-history-toggle[aria-expanded="true"]`,
            fm.haCard,
          );
          for (const selector of [
            ".fm-history-heading",
            ".fm-history-date",
            ".fm-history-jump",
          ] as const) {
            const el = queryRequired(historyPanel, selector, `${mode} filter_maintenance history`);
            assertTextContrast(el, fm.cardBg, `${mode} ${selector}`, fm.haCard);
          }

          // Open Meltem reference guide modal dialog and verify series tabs, shop links, filter items, and end-disc badges/swatches
          const guideDialog = queryRequired<HTMLDialogElement>(
            root,
            "dialog.fm-guide-dialog",
            `${mode} filter_maintenance`,
          );
          queryRequired<HTMLButtonElement>(
            root,
            "button.fm-guide-trigger",
            `${mode} filter_maintenance`,
          ).click();
          await fm.card.updateComplete;

          for (const selector of [
            ".fm-guide-dialog-title",
            '.fm-guide-tab[aria-selected="true"]',
            '.fm-guide-tab[aria-selected="false"]',
            "a.fm-shop-link",
            ".fm-guide-kit-text",
            ".fm-guide-shop-hint",
            "a.fm-article-link",
            ".fm-ref-filter-type",
            ".fm-ref-pos",
            ".fm-ref-filter-detail",
            ".fm-ref-badge.is-standard",
            ".fm-ref-badge:not(.is-standard)",
            ".fm-disc-badge",
            ".fm-guide-subheading",
            ".fm-guide-bullets li",
          ] as const) {
            const el = queryRequired(guideDialog, selector, `${mode} filter_maintenance guide`);
            assertTextContrast(el, fm.cardBg, `${mode} guide ${selector}`, fm.haCard);
          }

          // Shop & article external-link icons >= 3.0:1
          for (const [linkSel, iconSel] of [
            ["a.fm-shop-link", ".fm-shop-link-icon"],
            ["a.fm-article-link", ".fm-article-link-icon"],
          ] as const) {
            const link = queryRequired(guideDialog, linkSel, `${mode} guide link`);
            const icon = queryRequired(link, iconSel, `${mode} guide link icon`);
            expect(
              contrastRatio(
                renderedForeground(icon, fm.cardBg, fm.haCard),
                renderedBackground(link, fm.cardBg, fm.haCard),
              ),
              `${mode} guide ${linkSel} ${iconSel}`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          }

          // Turquoise & yellow end-disc swatches have visible >= 3.0:1 border definition alongside text label
          for (const discSel of [".fm-disc-dot.is-turquoise", ".fm-disc-dot.is-yellow"] as const) {
            const dot = queryRequired(guideDialog, discSel, `${mode} filter_maintenance guide`);
            const dotBorder = renderedBorderColor(
              dot,
              getComputedStyle(dot).borderTopColor,
              fm.cardBg,
              fm.haCard,
            );
            expect(
              contrastRatio(dotBorder, renderedBackdrop(dot, fm.cardBg, fm.haCard)),
              `${mode} guide ${discSel} border`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          }

          // Switch to second series tab (M-WRG-S) and verify tab & link contrast remain AA-compliant
          const inactiveTab = queryRequired<HTMLButtonElement>(
            guideDialog,
            '.fm-guide-tab[aria-selected="false"]',
            `${mode} guide M-WRG-S tab`,
          );
          inactiveTab.click();
          await fm.card.updateComplete;
          assertTextContrast(
            inactiveTab,
            fm.cardBg,
            `${mode} guide selected M-WRG-S tab`,
            fm.haCard,
          );
          assertTextContrast(
            queryRequired(guideDialog, "a.fm-shop-link", `${mode} guide M-WRG-S shop link`),
            fm.cardBg,
            `${mode} guide M-WRG-S shop link`,
            fm.haCard,
          );
        },
      );

      // 3. System health: warn KPI tile text/dot, unit status dots, and support footer prefix/links/icons
      await withMountedCard<MeltemSystemHealthCard>(
        {
          tag: "mv-browser-system-health-card",
          width: 1280,
          hostWidth: 900,
          dark,
          config: { show_header: true, room_navigation_enabled: true },
          hass: makeBrowserHass(contrastHealthPayload, "en"),
          waitForSelector: ".mv-kpi-tile.is-warn",
        },
        async (sh) => {
          const root = requireShadowRoot(sh.card, `${mode} system_health`);
          const warnTile = queryRequired(root, ".mv-kpi-tile.is-warn", `${mode} system_health`);
          for (const selector of [".sh-kpi-label", ".mv-kpi-val", ".sh-kpi-sub"] as const) {
            const el = queryRequired(warnTile, selector, `${mode} system_health`);
            assertTextContrast(
              el,
              sh.cardBg,
              `${mode} .mv-kpi-tile.is-warn ${selector}`,
              sh.haCard,
            );
          }
          const warnDot = queryRequired(warnTile, ".sh-kpi-dot.warn", `${mode} system_health`);
          assertBoxContrastAgainstBackdrop(
            warnDot,
            sh.cardBg,
            `${mode} .sh-kpi-dot.warn`,
            sh.haCard,
          );

          for (const dotClass of ["ok", "stale", "offline"] as const) {
            const dot = queryRequired(root, `.sh-dot.${dotClass}`, `${mode} system_health`);
            assertBoxContrastAgainstBackdrop(
              dot,
              sh.cardBg,
              `${mode} .sh-dot.${dotClass}`,
              sh.haCard,
            );
          }

          // On-demand report a problem trigger, preview panel, link text, and icons meet WCAG AA contrast
          const reportTrigger = queryRequired<HTMLButtonElement>(
            root,
            ".sh-links-footer button.sh-report-issue-trigger",
            `${mode} system_health`,
          );
          assertTextContrast(
            reportTrigger,
            sh.cardBg,
            `${mode} .sh-report-issue-trigger`,
            sh.haCard,
          );
          const reportTriggerBg = renderedBackground(reportTrigger, sh.cardBg, sh.haCard);
          for (const [idx, icon] of Array.from(
            reportTrigger.querySelectorAll("ha-icon"),
          ).entries()) {
            expect(
              contrastRatio(renderedForeground(icon, sh.cardBg, sh.haCard), reportTriggerBg),
              `${mode} .sh-report-issue-trigger icon#${idx}`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          }

          reportTrigger.click();
          await sh.card.updateComplete;
          const reportPanel = queryRequired(
            root,
            "#sh-issue-report-panel",
            `${mode} system_health`,
          );
          const reportLink = queryRequired<HTMLAnchorElement>(
            reportPanel,
            "a.sh-report-issue-link",
            `${mode} system_health`,
          );
          assertTextContrast(reportLink, sh.cardBg, `${mode} .sh-report-issue-link`, sh.haCard);
          const reportLinkBg = renderedBackground(reportLink, sh.cardBg, sh.haCard);
          for (const [idx, icon] of Array.from(reportLink.querySelectorAll("ha-icon")).entries()) {
            expect(
              contrastRatio(renderedForeground(icon, sh.cardBg, sh.haCard), reportLinkBg),
              `${mode} .sh-report-issue-link icon#${idx}`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          }
          for (const selector of [".sh-report-issue-copy", ".sh-report-issue-close"] as const) {
            const btn = queryRequired(reportPanel, selector, `${mode} system_health`);
            assertTextContrast(btn, sh.cardBg, `${mode} ${selector}`, sh.haCard);
          }

          // Expanded self-test controls, select border, results table, deviation labels, verdict chips, and hints
          const selfTestToggle = queryRequired<HTMLButtonElement>(
            root,
            ".sh-selftest-toggle",
            `${mode} system_health`,
          );
          assertTextContrast(selfTestToggle, sh.cardBg, `${mode} .sh-selftest-toggle`, sh.haCard);
          selfTestToggle.click();
          await sh.card.updateComplete;
          const selfTestPanel = queryRequired(root, "#sh-selftest-panel", `${mode} system_health`);
          for (const anim of selfTestPanel.getAnimations()) {
            anim.finish();
          }

          const stSelect = queryRequired<HTMLSelectElement>(
            root,
            "select#sh-selftest-target",
            `${mode} system_health`,
          );
          assertTextContrast(stSelect, sh.cardBg, `${mode} .sh-selftest-select`, sh.haCard);
          const stSelectBorder = renderedBorderColor(
            stSelect,
            getComputedStyle(stSelect).borderTopColor,
            sh.cardBg,
            sh.haCard,
          );
          expect(
            contrastRatio(stSelectBorder, renderedBackdrop(stSelect, sh.cardBg, sh.haCard)),
            `${mode} .sh-selftest-select border`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

          for (const selector of [
            ".sh-selftest-label",
            ".sh-selftest-start",
            ".sh-selftest-table th",
            ".sh-selftest-table td",
            ".sh-selftest-dev",
            ".sh-selftest-reason",
            ".sh-selftest-restore-err",
            ".sh-selftest-issue-hint",
            ".sh-selftest-unit-badges .mv-chip.is-ok",
            ".sh-selftest-unit-badges .mv-chip.is-error",
            ".sh-selftest-unit-badges .mv-chip.is-muted",
            ".sh-selftest-table .mv-chip.is-ok",
            ".sh-selftest-table .mv-chip.is-warn",
            ".sh-selftest-table .mv-chip.is-error",
          ] as const) {
            const el = queryRequired(root, selector, `${mode} system_health selftest`);
            assertTextContrast(el, sh.cardBg, `${mode} system_health ${selector}`, sh.haCard);
          }
        },
      );

      // 3b. System health running self-test: live progress text and cancel button contrast
      await withMountedCard<MeltemSystemHealthCard>(
        {
          tag: "mv-browser-system-health-card",
          width: 1280,
          hostWidth: 900,
          dark,
          config: { show_header: true },
          hass: makeBrowserHass(contrastRunningHealthPayload, "en"),
          waitForSelector: ".sh-selftest-cancel",
        },
        (shRunning) => {
          const root = requireShadowRoot(shRunning.card, `${mode} system_health running`);
          const runningPanel = queryRequired(
            root,
            "#sh-selftest-panel",
            `${mode} system_health running`,
          );
          for (const anim of runningPanel.getAnimations()) {
            anim.finish();
          }
          const progressText = queryRequired(
            root,
            ".sh-selftest-progress-text",
            `${mode} system_health running`,
          );
          assertTextContrast(
            progressText,
            shRunning.cardBg,
            `${mode} .sh-selftest-progress-text`,
            shRunning.haCard,
          );
          const cancelBtn = queryRequired<HTMLButtonElement>(
            root,
            ".sh-selftest-cancel",
            `${mode} system_health running`,
          );
          assertTextContrast(
            cancelBtn,
            shRunning.cardBg,
            `${mode} .sh-selftest-cancel`,
            shRunning.haCard,
          );
          const cancelIcon = queryRequired(cancelBtn, "ha-icon", `${mode} system_health running`);
          expect(
            contrastRatio(
              renderedForeground(cancelIcon, shRunning.cardBg, shRunning.haCard),
              renderedBackground(cancelBtn, shRunning.cardBg, shRunning.haCard),
            ),
            `${mode} .sh-selftest-cancel icon`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
        },
      );

      // 4. Climate chart multi-room palette: all 8 room colors + threshold >= 3.0:1 vs real plot & subtle bg, all 8 RGBs distinct
      await withMountedCard<MeltemClimateChartCard>(
        {
          tag: "mv-browser-climate-chart-card",
          width: 1280,
          hostWidth: 760,
          dark,
          config: { scope: "room", unit: "slave_2", default_metric: "temp" },
          hass: makeBrowserHass(
            async (msg) =>
              msg.type === "meltem_ventilation/climate_history_meta"
                ? contrastChartMeta
                : contrastChartHistory,
            "en",
          ),
          waitForSelector: ".mc-plot-svg",
        },
        (cc) => {
          const root = requireShadowRoot(cc.card, `${mode} climate_chart`);
          const plotSvg = queryRequired<SVGSVGElement>(
            root,
            ".mc-plot-svg",
            `${mode} climate_chart`,
          );
          const plotBg = renderedBackground(plotSvg, cc.cardBg, cc.haCard);
          const subtleBg = compositeOver(
            resolveCssTokenRgba(root, "--mv-surface-subtle", `${mode} climate_chart`),
            cc.cardBg,
          );
          const assertChartColorContrast = (token: string): RgbColor => {
            const rgba = resolveCssTokenRgba(root, token, `${mode} climate_chart`);
            const onPlot = compositeOver(rgba, plotBg);
            expect(
              contrastRatio(onPlot, plotBg),
              `${mode} ${token} vs .mc-plot-svg`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
            expect(
              contrastRatio(compositeOver(rgba, subtleBg), subtleBg),
              `${mode} ${token} vs --mv-surface-subtle`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
            return onPlot;
          };

          const resolvedRoomKeys: string[] = [];
          for (let i = 0; i < 8; i += 1) {
            resolvedRoomKeys.push(assertChartColorContrast(`--mc-room-${i}`).join(","));
          }
          expect(
            new Set(resolvedRoomKeys).size,
            `${mode} all 8 --mc-room-* colors must resolve to distinct RGB values`,
          ).toBe(8);
          assertChartColorContrast("--mc-color-threshold");
        },
      );

      // 5. Weekly schedule card: header, master switch, weekday tabs, detail rows, and inline form contrast in Light & Dark
      await withMountedCard<MeltemScheduleCard>(
        {
          tag: "mv-browser-schedule-card",
          width: 1280,
          hostWidth: 640,
          dark,
          config: { unit: "slave_2", show_header: true, language: "en" },
          hass: makeBrowserHass(makeBrowserUnitSchedulePayload({ language: "en" }), "en"),
          waitForSelector: '[role="tablist"]',
        },
        async (sc) => {
          const root = requireShadowRoot(sc.card, `${mode} schedule`);
          for (const sel of [
            "h2.mv-card-title",
            ".sc-subtitle",
            '.sc-day-row[aria-selected="true"] .sc-day-name-cell',
            '.sc-day-row[aria-selected="false"] .sc-day-name-cell',
            ".sc-detail-heading",
            ".sc-add-btn",
            ".sc-copy-btn",
            ".sc-clear-btn",
          ] as const) {
            assertTextContrast(
              queryRequired(root, sel, `${mode} schedule`),
              sc.cardBg,
              `${mode} schedule ${sel}`,
              sc.haCard,
            );
          }

          const masterSwitch = queryRequired<HTMLButtonElement>(
            root,
            '[role="switch"]',
            `${mode} schedule switch`,
          );
          assertBoxContrastAgainstBackdrop(
            masterSwitch,
            sc.cardBg,
            `${mode} schedule master switch`,
            sc.haCard,
          );

          // Open Add form and verify form controls meet WCAG AA contrast.
          queryRequired<HTMLButtonElement>(root, ".sc-add-btn", `${mode} schedule add`).click();
          await sc.card.updateComplete;
          const formPanel = queryRequired(root, "form.sc-form-panel", `${mode} schedule form`);
          for (const anim of formPanel.getAnimations({ subtree: true })) {
            anim.finish();
          }
          const modeSelect = queryRequired<HTMLSelectElement>(
            formPanel,
            ".sc-mode-select",
            `${mode} schedule mode select`,
          );
          assertTextContrast(modeSelect, sc.cardBg, `${mode} schedule .sc-mode-select`, sc.haCard);
          const submitBtn = queryRequired<HTMLButtonElement>(
            formPanel,
            'button[type="submit"]',
            `${mode} schedule submit`,
          );
          assertTextContrast(submitBtn, sc.cardBg, `${mode} schedule submit text`, sc.haCard);
        },
      );

      // 5b. Inactive weekly schedule hint and current-time marker contrast in Light & Dark
      await withMountedCard<MeltemScheduleCard>(
        {
          tag: "mv-browser-schedule-card",
          width: 1280,
          hostWidth: 640,
          dark,
          config: { unit: "slave_2", show_header: true, language: "en" },
          hass: makeBrowserHass(
            makeBrowserUnitSchedulePayload({
              language: "en",
              time_program_active: false,
              today_day_of_week: 1,
              today_minute_of_day: 1200,
            }),
            "en",
          ),
          waitForSelector: ".sc-timeline-section.is-inactive .sc-inactive-hint",
        },
        (scInactive) => {
          const root = requireShadowRoot(scInactive.card, `${mode} schedule inactive`);
          const hint = queryRequired(root, ".sc-inactive-hint", `${mode} schedule inactive hint`);
          assertTextContrast(
            hint,
            scInactive.cardBg,
            `${mode} schedule .sc-inactive-hint`,
            scInactive.haCard,
          );
          const hintIcon = queryRequired(hint, "ha-icon", `${mode} schedule inactive hint icon`);
          expect(
            contrastRatio(
              renderedForeground(hintIcon, scInactive.cardBg, scInactive.haCard),
              renderedBackground(hint, scInactive.cardBg, scInactive.haCard),
            ),
            `${mode} schedule .sc-inactive-hint icon`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

          const nowLine = queryRequired(root, ".sc-now-line", `${mode} schedule now line`);
          expect(
            contrastRatio(
              renderedBackground(nowLine, scInactive.cardBg, scInactive.haCard),
              scInactive.cardBg,
            ),
            `${mode} schedule .sc-now-line vs halo`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
        },
      );

      // 6. Device config hub card: header, table headers, selected/unselected rows, diff chips, and Align panel contrast in Light & Dark
      await withMountedCard<MeltemDeviceConfigHubCard>(
        {
          tag: "mv-browser-device-config-hub-card",
          width: 1280,
          hostWidth: 960,
          dark,
          config: { show_header: true, room_navigation_enabled: true, language: "en" },
          hass: makeBrowserHass(makeBrowserDeviceConfigHubPayload({ language: "en" }), "en"),
          waitForSelector: "table.dc-table",
        },
        async (hub) => {
          const root = requireShadowRoot(hub.card, `${mode} device_config_hub`);
          for (const sel of [
            "h2.mv-card-title",
            "table.dc-table th",
            "tr.dc-row.is-selected button.dc-row-btn",
            "tr.dc-row:not(.is-selected) button.dc-row-btn",
            ".dc-align-toggle",
          ] as const) {
            assertTextContrast(
              queryRequired(root, sel, `${mode} device_config_hub`),
              hub.cardBg,
              `${mode} device_config_hub ${sel}`,
              hub.haCard,
            );
          }

          // Open Align panel and verify reference select + start CTA contrast.
          queryRequired<HTMLButtonElement>(
            root,
            ".dc-align-toggle",
            `${mode} device_config_hub align`,
          ).click();
          await hub.card.updateComplete;
          const alignPanel = queryRequired(
            root,
            ".dc-align-panel",
            `${mode} device_config_hub align panel`,
          );
          for (const anim of alignPanel.getAnimations({ subtree: true })) {
            anim.finish();
          }
          const alignStart = queryRequired<HTMLButtonElement>(
            alignPanel,
            ".dc-align-start",
            `${mode} device_config_hub align start`,
          );
          assertTextContrast(
            alignStart,
            hub.cardBg,
            `${mode} device_config_hub .dc-align-start`,
            hub.haCard,
          );
        },
      );

      // 7. Integration settings card: header, disclosure titles/subtitles, inputs, selects, switch, and save bar in Light & Dark
      await withMountedCard<MeltemIntegrationSettingsCard>(
        {
          tag: "mv-browser-integration-settings-card",
          width: 1280,
          hostWidth: 960,
          dark,
          config: { show_header: true },
          hass: makeBrowserHass(makeBrowserIntegrationSettingsPayload({ language: "en" }), "en"),
          waitForSelector: ".ig-disclosure-btn",
        },
        async (ig) => {
          const root = requireShadowRoot(ig.card, `${mode} integration_settings`);
          const expandAll = queryRequired<HTMLButtonElement>(
            root,
            ".ig-header-actions .ig-toolbar-btn",
            `${mode} integration_settings expand all`,
          );
          if (expandAll.getAttribute("aria-expanded") !== "true") {
            expandAll.click();
            await ig.card.updateComplete;
          }
          for (const anim of ig.haCard.getAnimations({ subtree: true })) {
            anim.finish();
          }
          for (const sel of [
            "h2.mv-card-title",
            ".ig-header-actions .ig-toolbar-btn",
            ".ig-disclosure-title",
            ".ig-disclosure-sub",
            ".ig-seg-btn",
            ".ig-select",
            ".ig-input",
            ".ig-label",
          ] as const) {
            assertTextContrast(
              queryRequired(root, sel, `${mode} integration_settings`),
              ig.cardBg,
              `${mode} integration_settings ${sel}`,
              ig.haCard,
            );
          }

          // Toggle sidebar switch to reveal the Save/Discard bar and verify CTA contrast.
          const sw = queryRequired<HTMLButtonElement>(
            root,
            'button[role="switch"]',
            `${mode} integration_settings sidebar switch`,
          );
          sw.click();
          await ig.card.updateComplete;
          const saveBtn = queryRequired<HTMLButtonElement>(
            root,
            '.ig-save-bar button[type="submit"]',
            `${mode} integration_settings save button`,
          );
          assertTextContrast(
            saveBtn,
            ig.cardBg,
            `${mode} integration_settings save button`,
            ig.haCard,
          );
        },
      );

      // 8. Integration settings workspace mode: tree sidebar nav items, active item, room tabs, and save bar in Light & Dark
      await withMountedCard<MeltemIntegrationSettingsCard>(
        {
          tag: "mv-browser-integration-settings-card",
          width: 1280,
          hostWidth: 1080,
          dark,
          config: { show_header: true, layout: "workspace", room_navigation_enabled: true },
          hass: makeBrowserHass(
            (msg) =>
              msg.type === "meltem_ventilation/device_config_hub"
                ? makeBrowserDeviceConfigHubPayload({ language: "en" })
                : makeBrowserIntegrationSettingsPayload({ language: "en" }),
            "en",
          ),
          waitForSelector: ".ig-ws-sidebar",
        },
        async (ws) => {
          const root = requireShadowRoot(ws.card, `${mode} integration_settings_workspace`);
          for (const sel of [
            "h2.mv-card-title",
            ".ig-ws-header-sub",
            ".ig-ws-group-title",
            ".ig-ws-nav-btn.is-active",
            ".ig-ws-nav-btn:not(.is-active)",
            ".ig-ws-detail-title",
            ".ig-ws-detail-desc",
          ] as const) {
            assertTextContrast(
              queryRequired(root, sel, `${mode} integration_settings_workspace`),
              ws.cardBg,
              `${mode} integration_settings_workspace ${sel}`,
              ws.haCard,
            );
          }

          // Click first room in tree to expand its subpages and verify contrast
          const roomBtn = queryRequired<HTMLButtonElement>(
            root,
            ".ig-ws-room-btn",
            `${mode} integration_settings_workspace room btn`,
          );
          roomBtn.click();
          await ws.card.updateComplete;
          for (const sel of [
            ".ig-ws-crumb-room",
            ".ig-ws-subpage-btn.is-active",
            ".ig-ws-subpage-btn:not(.is-active)",
          ] as const) {
            assertTextContrast(
              queryRequired(root, sel, `${mode} integration_settings_workspace subpages`),
              ws.cardBg,
              `${mode} integration_settings_workspace ${sel}`,
              ws.haCard,
            );
          }

          // Open room overflow menu and verify danger Unbind menu item contrast (rest & hover)
          queryRequired<HTMLButtonElement>(
            root,
            ".ig-ws-room-menu-btn",
            `${mode} integration_settings_workspace room menu btn`,
          ).click();
          await ws.card.updateComplete;
          const menuPanel = queryRequired<HTMLElement>(
            root,
            ".ig-ws-room-menu",
            `${mode} integration_settings_workspace room menu`,
          );
          for (const anim of menuPanel.getAnimations()) {
            anim.finish();
          }
          const dangerMenuItem = queryRequired<HTMLButtonElement>(
            root,
            ".ig-ws-room-menu .mv-menu-item.is-danger",
            `${mode} integration_settings_workspace danger menu item`,
          );
          assertTextContrast(
            dangerMenuItem,
            ws.cardBg,
            `${mode} .mv-menu-item.is-danger rest`,
            ws.haCard,
          );
          await userEvent.hover(dangerMenuItem);
          try {
            flushCssTransitions(dangerMenuItem);
            assertTextContrast(
              dangerMenuItem,
              ws.cardBg,
              `${mode} .mv-menu-item.is-danger hover`,
              ws.haCard,
            );
          } finally {
            await userEvent.unhover(dangerMenuItem);
          }

          // Open Advanced & gateway node and verify danger Reboot & Unbind buttons + support footer external link contrast
          const navBtns = Array.from(root.querySelectorAll<HTMLButtonElement>(".ig-ws-nav-btn"));
          navBtns[3].click();
          await ws.card.updateComplete;
          assertTextContrast(
            queryRequired(root, '[data-action="reboot"]', `${mode} ig reboot btn`),
            ws.cardBg,
            `${mode} ig [data-action="reboot"]`,
            ws.haCard,
          );
          queryRequired<HTMLButtonElement>(
            root,
            ".ig-paired-toggle",
            `${mode} ig paired toggle`,
          ).click();
          await ws.card.updateComplete;
          assertTextContrast(
            queryRequired(root, ".ig-paired-unbind-btn", `${mode} ig unbind btn`),
            ws.cardBg,
            `${mode} ig .ig-paired-unbind-btn`,
            ws.haCard,
          );

          const supportPrefix = queryRequired(
            root,
            ".ig-support-prefix",
            `${mode} integration_settings_workspace`,
          );
          assertTextContrast(supportPrefix, ws.cardBg, `${mode} .ig-support-prefix`, ws.haCard);

          const extLink = queryRequired<HTMLAnchorElement>(
            root,
            ".ig-support-footer a.mv-ext-link",
            `${mode} integration_settings_workspace`,
          );
          const extIcon = queryRequired<HTMLElement>(
            extLink,
            ".mv-ext-link-icon",
            `${mode} integration_settings_workspace`,
          );
          assertTextContrast(extLink, ws.cardBg, `${mode} .mv-ext-link rest`, ws.haCard);
          assertVisibleBox(extIcon, getComputedStyle(extIcon), `${mode} .mv-ext-link-icon rest`);
          const restIconFg = renderedForeground(extIcon, ws.cardBg, ws.haCard);
          const restIconBg = renderedBackground(extIcon, ws.cardBg, ws.haCard);
          expect(
            contrastRatio(restIconFg, restIconBg),
            `${mode} .mv-ext-link-icon rest`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

          const restLinkFg = renderedForeground(extLink, ws.cardBg, ws.haCard);
          await userEvent.hover(extLink);
          try {
            await expect
              .poll(() => {
                flushCssTransitions(extLink);
                return renderedForeground(extLink, ws.cardBg, ws.haCard);
              })
              .not.toEqual(restLinkFg);
            flushCssTransitions(extLink);
            flushCssTransitions(extIcon);
            assertTextContrast(extLink, ws.cardBg, `${mode} .mv-ext-link hover`, ws.haCard);
            const hoverIconFg = renderedForeground(extIcon, ws.cardBg, ws.haCard);
            const hoverIconBg = renderedBackground(extIcon, ws.cardBg, ws.haCard);
            expect(hoverIconFg, `${mode} .mv-ext-link-icon hover changes appearance`).not.toEqual(
              restIconFg,
            );
            expect(
              getComputedStyle(extIcon).opacity,
              `${mode} .mv-ext-link-icon hover opacity`,
            ).toBe("1");
            expect(
              contrastRatio(hoverIconFg, hoverIconBg),
              `${mode} .mv-ext-link-icon hover`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          } finally {
            await userEvent.unhover(extLink);
          }
        },
      );
    }
  });
});
