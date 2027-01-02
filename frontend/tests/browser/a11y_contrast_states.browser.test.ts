/**
 * Chromium browser accessibility suite: reduced-motion WAAPI/CSS guards,
 * IntersectionObserver off-screen pause/resume, >= 24px touch hitboxes and 0px
 * tooltip halo overlap, and standalone MV_TOKENS contrast/IACVT probes.
 */

import { html, LitElement } from "lit";
import { describe, expect, it, vi } from "vitest";
import { commands } from "vitest/browser";

import type { MeltemCrossVentilationCard } from "../../src/cards/cross_vent/cross-vent-card.ts";
import type { MeltemHouseControlCard } from "../../src/cards/house/house-card.ts";
import type { MeltemHeatRecoveryCard } from "../../src/cards/hrv/hrv-card.ts";
import type { MeltemRoomCard } from "../../src/cards/room/room-card.ts";
import type { RoomOverviewPayload } from "../../src/generated/ws_types.ts";
import { defineElementOnce } from "../../src/registry.ts";
import {
  fanPlaybackRate,
  flowPlaybackRate,
  MAX_SAFE_FAN_RATE,
} from "../../src/shared/flow_motion.ts";
import {
  MV_ALERT_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_STATUS_TONE_STYLES,
  MV_TOKENS,
} from "../../src/styles/tokens.ts";
import type { HomeAssistant } from "../../src/types.ts";
import {
  makeFilterMaintenanceItem,
  makeFilterMaintenancePayload,
  makeSettingField,
} from "../helpers/fixtures.ts";
import { makeSubHass } from "../helpers/hass.ts";
import {
  applyHaCoreTheme,
  assertCardTooltipClearance,
  assertTextContrast,
  assertVisibleBox,
  assertWaapiReducedMotionStopped,
  assertWaapiState,
  flushCssTransitions,
  parseOpacity,
  queryRequired,
  renderedBackground,
  renderedBorderColor,
  renderedForeground,
  resolveCssTokenRgba,
  WCAG_NON_TEXT_RATIO,
  WCAG_NORMAL_TEXT_RATIO,
  WHITE_RGB,
  withMountedCard,
} from "./a11y_contrast_helpers.ts";
import {
  applyHaTheme,
  type BrowserCardTag,
  compositeOver,
  contrastRatio,
  makeBrowserChartMeta,
  makeBrowserCrossVentPayload,
  makeBrowserHass,
  makeBrowserHousePayload,
  makeBrowserMatrixPayload,
  makeBrowserRoomPayload,
  makeBrowserUnitSettingsPayload,
  parseRgba,
  requireShadowRoot,
  setupBrowserSuite,
  TEST_NOW_MS,
} from "./browser_helpers.ts";

setupBrowserSuite();

const MV_TEXT_TOKENS = ["--mv-primary-ink", "--mv-subtle-muted"] as const;
const MV_ACCENT_TOKENS = [
  "--mv-warn-accent",
  "--mv-error-accent",
  "--mv-primary-accent",
  "--mv-fan-accent",
  "--mv-supply-accent",
  "--mv-extract-accent",
  "--mv-intensive-accent",
  "--mv-outdoor-accent",
  "--mv-exhaust-accent",
  "--mv-recovery-accent",
  "--mv-co2-accent",
  "--mv-voc-accent",
] as const;
const MV_SLIDER_FILL_TOKENS = [
  "--mv-slider-fill-balanced",
  "--mv-slider-fill-supply",
  "--mv-slider-fill-extract",
  "--mv-slider-fill-intensive",
] as const;
const MV_FALLBACK_TOKENS = [
  "--mv-divider",
  "--mv-border-strong",
  "--mv-control-border",
  "--mv-surface-card",
  "--mv-surface-subtle",
  "--mv-surface-tonal",
  "--mv-surface-tonal-hover",
  "--mv-surface-recessed",
  "--mv-active-fill",
  "--mv-fan-badge-bg",
  "--mv-primary-fill",
  ...MV_TEXT_TOKENS,
  ...MV_ACCENT_TOKENS,
  ...MV_SLIDER_FILL_TOKENS,
] as const;

const ICON_BADGE_PROBE_TONES = [
  ["primary", "", "mdi:fan"],
  ["fan", "is-fan", "mdi:fan"],
  ["ok", "is-ok", "mdi:check-circle-outline"],
  ["info", "is-info", "mdi:snowflake-alert"],
  ["warn", "is-warn", "mdi:alert-outline"],
  ["error", "is-error", "mdi:alert-circle-outline"],
  ["intensive", "is-intensive", "mdi:fan-plus"],
  ["off", "is-off", "mdi:fan-off"],
] as const;

const HEADER_CHIP_PROBE_TONES = [
  ["neutral", "", "mdi:fan", "Manual"],
  ["active", "is-active", "mdi:fan", "Active"],
  ["ok", "is-ok", "mdi:check-circle-outline", "Balanced"],
  ["info", "is-info", "mdi:molecule-co2", "CO2"],
  ["warn", "is-warn", "mdi:alert-outline", "Warning"],
  ["error", "is-error", "mdi:lan-disconnect", "Offline"],
  ["intensive", "is-intensive", "mdi:fan-plus", "Intensive"],
] as const;

const ALERT_PROBE_ROWS = [
  ["sev-error", "mdi:alert-circle-outline", "Error", "Gateway did not respond."],
  ["sev-warning", "mdi:alert-outline", "Warning", "Readback differed from target."],
  ["sev-info", "mdi:information-outline", "Info", "Cross-ventilation active."],
] as const;

class MvTokenProbe extends LitElement {
  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_CHIP_STYLES,
    MV_STATUS_TONE_STYLES,
  ];

  protected override render() {
    return html`
      <ha-card class="tone-blue"></ha-card>
      <ha-card class="tone-amber"></ha-card>
      <ha-card class="tone-red"></ha-card>
      <ha-card class="tone-grey"></ha-card>
      <ha-card class="tone-green">
        <div class="mv-badge-probe-row">
          ${ICON_BADGE_PROBE_TONES.map(
            ([tone, cls, icon]) => html`
              <span class="mv-icon-badge ${cls}" data-badge-tone=${tone} aria-hidden="true">
                <ha-icon icon=${icon} aria-hidden="true"></ha-icon>
              </span>
            `,
          )}
        </div>
        <div class="mv-chip-probe-row">
          ${HEADER_CHIP_PROBE_TONES.map(
            ([tone, cls, icon, label]) => html`
              <span class="mv-chip ${cls}" data-chip-tone=${tone}>
                <ha-icon icon=${icon} aria-hidden="true"></ha-icon>
                <span class="mv-chip-probe-label">${label}</span>
              </span>
            `,
          )}
        </div>
        <div class="mv-alert-stack">
          ${ALERT_PROBE_ROWS.map(
            ([sev, icon, title, detail]) => html`
              <button type="button" class="mv-alert-row ${sev}">
                <ha-icon class="mv-alert-row-icon" icon=${icon} aria-hidden="true"></ha-icon>
                <span class="mv-alert-row-text">
                  <span class="mv-alert-row-title">${title}</span>
                  <span class="mv-alert-row-detail">${detail}</span>
                </span>
              </button>
            `,
          )}
        </div>
        <button type="button" class="mv-retry-btn">
          <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
          <span>Retry</span>
        </button>
        <button type="button" class="mv-chip mv-rtl-probe-chip">
          <span>Unit</span>
          <ha-icon class="mv-drill-icon" icon="mdi:chevron-right" aria-hidden="true"></ha-icon>
        </button>
      </ha-card>
    `;
  }
}

defineElementOnce("mv-browser-token-probe", MvTokenProbe);

describe("Meltem motion, touch clearance, and design-token WCAG AA contrast in real Chromium", () => {
  it("cards respect prefers-reduced-motion: reduce in real Chromium", async () => {
    await commands.setReducedMotion("no-preference");
    expect(window.matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(false);

    await withMountedCard<MeltemHeatRecoveryCard>(
      {
        tag: "mv-browser-hrv-card",
        width: 760,
        height: 2200,
        config: { unit: "slave_2", show_header: true },
        hass: makeBrowserHass(makeBrowserRoomPayload()),
        waitForSelector: ".mv-hrv-stream-flow",
      },
      async (hrv) => {
        await withMountedCard<MeltemRoomCard>(
          {
            tag: "mv-browser-room-card",
            width: 360,
            height: 2200,
            config: { unit: "slave_2", show_header: true },
            hass: makeBrowserHass(
              () =>
                new Promise<RoomOverviewPayload>(() => {
                  // Keep card in loading skeleton state.
                }),
            ),
            waitForSelector: ".mv-skel-box",
          },
          async (skel) => {
            const hrvRoot = requireShadowRoot(hrv.card, "hrv");
            const streamFlows = Array.from(
              hrvRoot.querySelectorAll<SVGElement>(".mv-hrv-stream-flow"),
            );
            expect(streamFlows.length, "hrv must render airstream flow paths").toBeGreaterThan(0);
            const skelBox = queryRequired(
              requireShadowRoot(skel.card, "room skeleton"),
              ".mv-skel-box",
              "room skeleton",
            );

            const { hass: roomSubHass, push: pushActiveRoom } = makeSubHass(
              makeBrowserRoomPayload({
                supply_measured: 40,
                extract_measured: 40,
                max_airflow: 100,
                write_status: "pending",
                write_status_at: "2026-12-22T20:00:01Z",
                alerts: [],
              }),
              { callService: async () => ({}) },
            );
            await withMountedCard<MeltemRoomCard>(
              {
                tag: "mv-browser-room-card",
                width: 360,
                height: 2200,
                config: { unit: "slave_2", layout: "full", show_header: true },
                hass: roomSubHass,
                waitForSelector: ".mv-fan-rotor",
              },
              async (activeRoom) => {
                await withMountedCard<MeltemHouseControlCard>(
                  {
                    tag: "mv-browser-house-card",
                    width: 480,
                    height: 2200,
                    config: { show_header: true },
                    hass: makeBrowserHass(makeBrowserHousePayload()),
                    waitForSelector: ".mv-balance-track",
                  },
                  async (house) => {
                    const roomRoot = requireShadowRoot(activeRoom.card, "active room");
                    const houseRoot = requireShadowRoot(house.card, "house");
                    const rotor = queryRequired(roomRoot, ".mv-fan-rotor", "active room");
                    const pendingChip = queryRequired(
                      roomRoot,
                      ".mv-hero-write-chip.mv-pending-pulse",
                      "active room",
                    );
                    const houseFlowCell = queryRequired(
                      houseRoot,
                      ".mv-flow-cell.is-supply",
                      "house",
                    );
                    const houseBalFill = queryRequired(
                      houseRoot,
                      ".mv-balance-fill.dir-positive",
                      "house",
                    );
                    const houseFlowLines = Array.from(
                      houseRoot.querySelectorAll<SVGElement>(".mv-hf-flow-line"),
                    );
                    expect(
                      houseFlowLines.length,
                      "house must render animated airflow lines",
                    ).toBeGreaterThan(0);
                    queryRequired<HTMLButtonElement>(houseRoot, ".mv-preset-off", "house").click();
                    await house.card.updateComplete;
                    const confirmBar = queryRequired(houseRoot, ".mv-confirm-bar", "house");

                    const expectedHrvRate = flowPlaybackRate(40, 100);
                    const expectedFanRate = fanPlaybackRate(40, 100);

                    // Baseline under `no-preference`: WAAPI motion and CSS animations/transitions are active.
                    await vi.waitFor(() => {
                      for (const pathEl of streamFlows) {
                        assertWaapiState(pathEl, "running", "hrv stream flow", {
                          exact: expectedHrvRate,
                        });
                      }
                      for (const lineEl of houseFlowLines) {
                        assertWaapiState(lineEl, "running", "house flow line");
                      }
                      expect(getComputedStyle(skelBox).animationName).not.toBe("none");
                      assertWaapiState(rotor, "running", "active room fan rotor", {
                        exact: expectedFanRate,
                        max: MAX_SAFE_FAN_RATE,
                      });
                      const pendingStyle = getComputedStyle(pendingChip);
                      expect(pendingStyle.animationName).toBe("mv-pulse");
                      expect(pendingStyle.animationPlayState).toBe("running");
                    });
                    expect(getComputedStyle(confirmBar).animationName).toBe("mv-panel-in");
                    expect(getComputedStyle(houseFlowCell).transitionDuration).toBe("0.16s");
                    expect(getComputedStyle(houseBalFill).transitionDuration).toBe("0.22s");

                    // Under `prefers-reduced-motion: reduce`, all WAAPI, reveal, confirm, and bar motions stop.
                    await commands.setReducedMotion("reduce");
                    try {
                      expect(window.matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(
                        true,
                      );
                      await vi.waitFor(() => {
                        for (const pathEl of streamFlows) {
                          assertWaapiReducedMotionStopped(pathEl, "hrv stream flow");
                        }
                        for (const lineEl of houseFlowLines) {
                          assertWaapiReducedMotionStopped(lineEl, "house flow line");
                        }
                        assertWaapiReducedMotionStopped(rotor, "active room fan rotor");
                      });
                      expect(getComputedStyle(skelBox).animationName).toBe("none");
                      expect(getComputedStyle(pendingChip).animationName).toBe("none");
                      expect(getComputedStyle(confirmBar).animationName).toBe("none");
                      expect(getComputedStyle(houseFlowCell).transitionDuration).toBe("0s");
                      expect(getComputedStyle(houseBalFill).transitionDuration).toBe("0s");

                      // Opening Custom panel & confirming a room write also keep animationName === "none".
                      queryRequired<HTMLButtonElement>(
                        houseRoot,
                        ".mv-preset-custom",
                        "house",
                      ).click();
                      await house.card.updateComplete;
                      const customPanel = queryRequired(houseRoot, ".mv-custom-panel", "house");
                      expect(getComputedStyle(customPanel).animationName).toBe("none");

                      const intensiveBtn = queryRequired<HTMLButtonElement>(
                        roomRoot,
                        ".mv-controls-row .mv-intensive-btn",
                        "active room",
                      );
                      intensiveBtn.click();
                      await vi.waitFor(() => {
                        expect(intensiveBtn.disabled).toBe(false);
                      });
                      pushActiveRoom(
                        makeBrowserRoomPayload({
                          supply_measured: 40,
                          extract_measured: 40,
                          max_airflow: 100,
                          write_status: "confirmed",
                          write_status_at: "2026-12-22T20:00:02Z",
                          alerts: [],
                        }),
                      );
                      await activeRoom.card.updateComplete;
                      const confirmedChip = queryRequired(
                        roomRoot,
                        ".mv-hero-write-chip.mv-confirm-enter",
                        "active room",
                      );
                      expect(getComputedStyle(confirmedChip).animationName).toBe("none");
                    } finally {
                      await commands.setReducedMotion("no-preference");
                    }
                  },
                );
              },
            );
          },
        );
      },
    );

    // Verify cross-ventilation studio architectural house flow independently at top of viewport.
    await withMountedCard<MeltemCrossVentilationCard>(
      {
        tag: "mv-browser-cross-vent-card",
        width: 760,
        height: 1200,
        config: { show_header: true },
        hass: makeBrowserHass(makeBrowserCrossVentPayload()),
        waitForSelector: ".mv-cv-stage .mv-hf-flow-line",
      },
      async (cv) => {
        const cvRoot = requireShadowRoot(cv.card, "cross_vent");
        const cvFlowLines = Array.from(cvRoot.querySelectorAll<SVGElement>(".mv-hf-flow-line"));
        expect(cvFlowLines.length, "cross_vent must render animated airflow lines").toBeGreaterThan(
          0,
        );
        await vi.waitFor(() => {
          for (const lineEl of cvFlowLines) {
            assertWaapiState(lineEl, "running", "cross_vent flow line");
          }
        });
        await commands.setReducedMotion("reduce");
        try {
          await vi.waitFor(() => {
            for (const lineEl of cvFlowLines) {
              assertWaapiReducedMotionStopped(lineEl, "cross_vent flow line");
            }
          });
        } finally {
          await commands.setReducedMotion("no-preference");
        }
        await vi.waitFor(() => {
          for (const lineEl of cvFlowLines) {
            assertWaapiState(lineEl, "running", "cross_vent flow line resumed");
          }
        });
      },
    );
  });

  it("pauses WAAPI fan rotor and airflow streamlines off-screen via IntersectionObserver and resumes on scroll in real Chromium", async () => {
    await commands.setReducedMotion("no-preference");
    const spacer = document.createElement("div");
    spacer.style.height = "1500px";
    document.body.appendChild(spacer);
    try {
      const expectedFanRate = fanPlaybackRate(40, 100);
      await withMountedCard<MeltemRoomCard>(
        {
          tag: "mv-browser-room-card",
          width: 360,
          height: 500,
          config: { unit: "slave_2", layout: "full", show_header: true },
          hass: makeBrowserHass(
            makeBrowserRoomPayload({
              supply_measured: 40,
              extract_measured: 40,
              max_airflow: 100,
              write_status: null,
              alerts: [],
            }),
          ),
          waitForSelector: ".mv-fan-rotor",
        },
        async ({ card }) => {
          const roomRoot = requireShadowRoot(card, "offscreen room");
          const rotor = queryRequired(roomRoot, ".mv-fan-rotor", "offscreen room");

          await vi.waitFor(() => {
            assertWaapiState(rotor, "paused", "offscreen room rotor", {
              exact: expectedFanRate,
              max: MAX_SAFE_FAN_RATE,
            });
          });

          card.scrollIntoView({ behavior: "instant" });
          await vi.waitFor(() => {
            assertWaapiState(rotor, "running", "visible room rotor", {
              exact: expectedFanRate,
              max: MAX_SAFE_FAN_RATE,
            });
          });
        },
      );

      window.scrollTo(0, 0);
      await withMountedCard<MeltemHouseControlCard>(
        {
          tag: "mv-browser-house-card",
          width: 480,
          height: 500,
          config: { show_header: true },
          hass: makeBrowserHass(makeBrowserHousePayload()),
          waitForSelector: ".mv-hf-flow-line",
        },
        async ({ card }) => {
          const houseRoot = requireShadowRoot(card, "offscreen house");
          const svgEl = queryRequired(houseRoot, ".mv-hf-svg", "offscreen house");
          const flowLines = Array.from(houseRoot.querySelectorAll<SVGElement>(".mv-hf-flow-line"));
          expect(flowLines.length, "offscreen house flow lines").toBeGreaterThan(0);

          await vi.waitFor(() => {
            expect(svgEl.classList.contains("is-paused")).toBe(true);
            for (const lineEl of flowLines) {
              assertWaapiState(lineEl, "paused", "offscreen house flow line");
            }
          });

          card.scrollIntoView({ behavior: "instant" });
          await vi.waitFor(() => {
            expect(svgEl.classList.contains("is-paused")).toBe(false);
            for (const lineEl of flowLines) {
              assertWaapiState(lineEl, "running", "visible house flow line");
            }
          });
        },
      );

      window.scrollTo(0, 0);
      await withMountedCard<MeltemCrossVentilationCard>(
        {
          tag: "mv-browser-cross-vent-card",
          width: 480,
          height: 700,
          config: {
            show_header: true,
            presets: [
              {
                name: "Test",
                supply_units: ["slave_2", "slave_3"],
                extract_units: ["slave_4"],
                airflow: 40,
                balance_airflow: true,
              },
            ],
          },
          hass: makeBrowserHass(makeBrowserCrossVentPayload()),
          waitForSelector: ".mv-cv-preset-btn",
        },
        async ({ card }) => {
          const cvRoot = requireShadowRoot(card, "offscreen cross-vent");
          queryRequired<HTMLButtonElement>(
            cvRoot,
            ".mv-cv-preset-btn",
            "offscreen cross-vent",
          ).click();
          await card.updateComplete;
          const svgEl = queryRequired(cvRoot, ".mv-hf-svg", "offscreen cross-vent");
          const flowLines = Array.from(cvRoot.querySelectorAll<SVGElement>(".mv-hf-flow-line"));
          expect(flowLines.length, "offscreen cross-vent flow lines").toBeGreaterThan(0);

          await vi.waitFor(() => {
            expect(svgEl.classList.contains("is-paused")).toBe(true);
            for (const lineEl of flowLines) {
              assertWaapiState(lineEl, "paused", "offscreen cross-vent flow line");
            }
          });

          card.scrollIntoView({ behavior: "instant" });
          await vi.waitFor(() => {
            expect(svgEl.classList.contains("is-paused")).toBe(false);
            for (const lineEl of flowLines) {
              assertWaapiState(lineEl, "running", "visible cross-vent flow line");
            }
          });
        },
      );

      window.scrollTo(0, 0);
      await withMountedCard<MeltemHeatRecoveryCard>(
        {
          tag: "mv-browser-hrv-card",
          width: 760,
          height: 500,
          config: { unit: "slave_2", show_header: true },
          hass: makeBrowserHass(makeBrowserRoomPayload()),
          waitForSelector: ".mv-hrv-stream-flow",
        },
        async ({ card }) => {
          const hrvRoot = requireShadowRoot(card, "offscreen hrv");
          const svgEl = queryRequired(hrvRoot, ".mv-hrv-svg", "offscreen hrv");
          const streamFlows = Array.from(
            hrvRoot.querySelectorAll<SVGElement>(".mv-hrv-stream-flow"),
          );
          expect(streamFlows.length, "offscreen hrv stream flows").toBeGreaterThan(0);

          await vi.waitFor(() => {
            expect(svgEl.classList.contains("is-paused")).toBe(true);
            for (const pathEl of streamFlows) {
              assertWaapiState(pathEl, "paused", "offscreen hrv stream flow", {
                exact: flowPlaybackRate(40, 100),
              });
            }
          });

          card.scrollIntoView({ behavior: "instant" });
          await vi.waitFor(() => {
            expect(svgEl.classList.contains("is-paused")).toBe(false);
            for (const pathEl of streamFlows) {
              assertWaapiState(pathEl, "running", "visible hrv stream flow", {
                exact: flowPlaybackRate(40, 100),
              });
            }
          });
        },
      );
    } finally {
      spacer.remove();
    }
  });

  it("enforces >= 24px touch hitboxes and 0px <mv-tooltip> (-7px halo) overlap across all 7 tooltip-bearing cards at 360px and 412px", async () => {
    const baseCrossVent = makeBrowserCrossVentPayload();
    const sampleChartMeta = makeBrowserChartMeta({
      humidity_starting_point: 55,
      co2_starting_point: 900,
    });
    const sampleChartHistory = {
      "sensor.living_extract_temp": [
        { s: "21.5", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
        { s: "21.8", lu: TEST_NOW_MS / 1000 },
      ],
      "sensor.living_supply_temp": [
        { s: "19.2", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
        { s: "19.6", lu: TEST_NOW_MS / 1000 },
      ],
      "sensor.living_outdoor_temp": [
        { s: "4.0", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
        { s: "4.5", lu: TEST_NOW_MS / 1000 },
      ],
      "sensor.living_exhaust_temp": [
        { s: "6.5", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
        { s: "6.8", lu: TEST_NOW_MS / 1000 },
      ],
    };
    const baseMatrix = makeBrowserMatrixPayload();

    interface TooltipCardSpec {
      readonly name: string;
      readonly tag: BrowserCardTag;
      readonly config: Record<string, unknown>;
      readonly makeHass: () => HomeAssistant;
      readonly waitForSelector: string;
      readonly minTooltips?: number;
    }

    const tooltipSpecs: readonly TooltipCardSpec[] = [
      {
        name: "room",
        tag: "mv-browser-room-card",
        config: { unit: "slave_2", layout: "full", show_header: true, show_kpis: true },
        makeHass: () =>
          makeBrowserHass(
            makeBrowserRoomPayload({
              write_status: "mismatch",
              write_status_detail: "Readback differed from target.",
              heat_recovery_efficiency: null,
              heat_recovery_status: "temperature_spread_too_small",
            }),
          ),
        waitForSelector: ".mv-room-name",
        minTooltips: 2,
      },
      {
        name: "house",
        tag: "mv-browser-house-card",
        config: { show_header: true, cross_ventilation_path: "cross-ventilation" },
        makeHass: () =>
          makeBrowserHass(
            makeBrowserHousePayload({ totals_complete: false, unknown_units: ["Bad"] }),
          ),
        waitForSelector: ".mv-cross-banner",
      },
      {
        name: "cross_vent",
        tag: "mv-browser-cross-vent-card",
        config: { show_header: true },
        makeHass: () =>
          makeBrowserHass({
            ...baseCrossVent,
            units: baseCrossVent.units.map((u, idx) =>
              idx === 0
                ? {
                    ...u,
                    write_status: "mismatch" as const,
                    write_status_detail: "Readback differed.",
                  }
                : u,
            ),
          }),
        waitForSelector: ".mv-cv-preview",
        minTooltips: 2,
      },
      {
        name: "hrv",
        tag: "mv-browser-hrv-card",
        config: { unit: "slave_2", show_header: true },
        makeHass: () =>
          makeBrowserHass(
            makeBrowserRoomPayload({
              heat_recovery_efficiency: null,
              heat_recovery_status: "temperature_spread_too_small",
            }),
          ),
        waitForSelector: ".mv-hrv-svg",
        minTooltips: 2,
      },
      {
        name: "climate_chart",
        tag: "mv-browser-climate-chart-card",
        config: { unit: "slave_2", default_metric: "temp", default_range: "24h" },
        makeHass: () =>
          makeBrowserHass(async (msg) =>
            msg.type === "meltem_ventilation/climate_history_meta"
              ? sampleChartMeta
              : sampleChartHistory,
          ),
        waitForSelector: ".mc-plot-wrap",
      },
      {
        name: "unit_settings",
        tag: "mv-browser-unit-settings-card",
        config: { unit: "slave_2", show_header: true, default_expand_curves: true },
        makeHass: () =>
          makeBrowserHass(
            makeBrowserUnitSettingsPayload({
              humidity_settings: [
                makeSettingField({
                  key: "humidity_starting_point",
                  entity_id: "number.living_h_start",
                  value: 60,
                  min_value: 40,
                  max_value: 80,
                  step: 1,
                  write_status: "mismatch",
                  write_status_detail: "Readback differed from target.",
                }),
                makeSettingField({
                  key: "humidity_min_level",
                  entity_id: "number.living_h_min",
                  value: 20,
                }),
                makeSettingField({
                  key: "humidity_max_level",
                  entity_id: "number.living_h_max",
                  value: 70,
                  min_value: 10,
                }),
              ],
              external_input_settings: [],
            }),
          ),
        waitForSelector: ".us-curve-svg",
      },
      {
        name: "climate_matrix",
        tag: "mv-browser-climate-matrix-card",
        config: { show_header: true, room_navigation_enabled: true },
        makeHass: () => makeBrowserHass({ ...baseMatrix, units: baseMatrix.units.slice(0, 2) }),
        waitForSelector: ".cm-row",
        minTooltips: 2,
      },
      {
        name: "filter_maintenance",
        tag: "mv-browser-filter-maintenance-card",
        config: { show_header: true, room_navigation_enabled: true },
        makeHass: () =>
          makeBrowserHass(
            makeFilterMaintenancePayload({
              language: "de",
              can_manage: true,
              filters: [
                makeFilterMaintenanceItem({
                  unit_key: "slave_2",
                  name: "Wohnzimmer",
                  days_until_filter_change: 140,
                  check_recommended: true,
                  check_acknowledged: false,
                  navigation_path: "room-slave-2",
                }),
              ],
            }),
          ),
        waitForSelector: ".fm-check-banner",
        minTooltips: 1,
      },
    ];

    for (const width of [360, 412] as const) {
      for (const spec of tooltipSpecs) {
        await withMountedCard(
          {
            tag: spec.tag,
            width,
            height: 1000,
            config: spec.config,
            hass: spec.makeHass(),
            waitForSelector: spec.waitForSelector,
          },
          async ({ card }) => {
            await assertCardTooltipClearance(`${spec.name}@${width}`, card, spec.minTooltips);
          },
        );
      }
    }

    // Also verify house-card incomplete-totals tooltip clearance at the 900px desktop 3-column split-edge.
    const houseSpec = tooltipSpecs.find((s) => s.name === "house");
    expect(houseSpec).toBeDefined();
    if (houseSpec) {
      await withMountedCard(
        {
          tag: houseSpec.tag,
          width: 900,
          height: 1000,
          config: houseSpec.config,
          hass: houseSpec.makeHass(),
          waitForSelector: houseSpec.waitForSelector,
        },
        async ({ card }) => {
          await assertCardTooltipClearance("house@900", card, houseSpec.minTooltips);
        },
      );
    }
  });

  it("resolves MV_TOKENS without HA root vars and enforces WCAG AA contrast on tokens, focus rings, icon badges, semantic chips, alert bars, and control borders", async () => {
    const wrap = document.createElement("div");
    wrap.style.cssText = "width: 360px;";
    const probe = document.createElement("mv-browser-token-probe");
    expect(probe).toBeInstanceOf(MvTokenProbe);
    if (!(probe instanceof MvTokenProbe)) return;

    wrap.appendChild(probe);
    document.body.appendChild(wrap);
    try {
      await probe.updateComplete;
      const probeRoot = requireShadowRoot(probe, "MvTokenProbe");

      // 1. Standalone fallback resolution (no HA theme variables set on :root)
      const fallbackStyle = getComputedStyle(probe);
      for (const token of MV_FALLBACK_TOKENS) {
        expect(fallbackStyle.getPropertyValue(token).trim(), `fallback ${token}`).not.toBe("");
        resolveCssTokenRgba(probeRoot, token, "fallback");
      }

      // 2. Retry button icon sizing & polymorphic button.mv-alert-row width + alignment
      const retryIcon = queryRequired(probeRoot, ".mv-retry-btn ha-icon", "MvTokenProbe");
      expect(retryIcon.getBoundingClientRect().width).toBe(15);
      expect(retryIcon.getBoundingClientRect().height).toBe(15);
      const alertBtn = queryRequired<HTMLButtonElement>(
        probeRoot,
        "button.mv-alert-row",
        "MvTokenProbe",
      );
      const alertBtnStyle = getComputedStyle(alertBtn);
      expect(alertBtnStyle.textAlign).toBe("start");
      expect(alertBtnStyle.cursor).toBe("pointer");
      expect(alertBtn.getBoundingClientRect().width).toBeGreaterThan(300);

      // 3. RTL drill chevron inside .mv-chip mirrors horizontally without vertical shift
      wrap.dir = "rtl";
      try {
        await probe.updateComplete;
        const chipChevron = queryRequired(
          probeRoot,
          '.mv-rtl-probe-chip .mv-drill-icon[icon="mdi:chevron-right"]',
          "MvTokenProbe RTL",
        );
        expect(getComputedStyle(chipChevron).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
      } finally {
        wrap.dir = "ltr";
      }

      // 4. Light, Dark, and HA Core (#e5e5e5) WCAG 2.1 AA / SC 1.4.11 contrast for tokens, focus rings, icon badges, semantic chips, alert bars, and control borders
      const greenCard = queryRequired(probeRoot, "ha-card.tone-green", "MvTokenProbe");
      const tokenThemes = [
        { mode: "Light", apply: () => applyHaTheme(false) },
        { mode: "Dark", apply: () => applyHaTheme(true) },
        { mode: "HA Core Light (#e5e5e5)", apply: () => applyHaCoreTheme(false) },
        { mode: "HA Core Dark (#e5e5e5)", apply: () => applyHaCoreTheme(true) },
      ] as const;
      for (const { mode, apply } of tokenThemes) {
        const cardBg = apply();
        await probe.updateComplete;
        flushCssTransitions(probeRoot);
        const subtleBg = compositeOver(
          resolveCssTokenRgba(probeRoot, "--mv-surface-subtle", `${mode} MV_TOKENS`),
          cardBg,
        );
        const tonalBg = compositeOver(
          resolveCssTokenRgba(probeRoot, "--mv-surface-tonal", `${mode} MV_TOKENS`),
          cardBg,
        );
        const recessedBg = compositeOver(
          resolveCssTokenRgba(probeRoot, "--mv-surface-recessed", `${mode} MV_TOKENS`),
          cardBg,
        );
        expect(subtleBg, `${mode} --mv-surface-subtle aliases --mv-surface-tonal`).toEqual(tonalBg);

        const assertTokenOnSurfaces = (token: string, minRatio: number): void => {
          const rgba = resolveCssTokenRgba(probeRoot, token, `${mode} MV_TOKENS`);
          expect(
            contrastRatio(compositeOver(rgba, cardBg), cardBg),
            `${mode} ${token} vs card`,
          ).toBeGreaterThanOrEqual(minRatio);
          expect(
            contrastRatio(compositeOver(rgba, tonalBg), tonalBg),
            `${mode} ${token} vs tonal`,
          ).toBeGreaterThanOrEqual(minRatio);
        };

        for (const textToken of MV_TEXT_TOKENS) {
          assertTokenOnSurfaces(textToken, WCAG_NORMAL_TEXT_RATIO);
        }
        for (const accentToken of MV_ACCENT_TOKENS) {
          assertTokenOnSurfaces(accentToken, WCAG_NON_TEXT_RATIO);
        }
        for (const sliderToken of MV_SLIDER_FILL_TOKENS) {
          const sliderRgb = compositeOver(
            resolveCssTokenRgba(probeRoot, sliderToken, `${mode} MV_TOKENS`),
            recessedBg,
          );
          expect(
            contrastRatio(sliderRgb, recessedBg),
            `${mode} ${sliderToken} vs --mv-surface-recessed`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          expect(
            contrastRatio(WHITE_RGB, sliderRgb),
            `${mode} white handle pill vs ${sliderToken}`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
        }

        // Primary CTA fill >= 4.5:1 with white text AND >= 3.0:1 against card background
        const primaryFillRgb = compositeOver(
          resolveCssTokenRgba(probeRoot, "--mv-primary-fill", `${mode} MV_TOKENS`),
          cardBg,
        );
        expect(
          contrastRatio(WHITE_RGB, primaryFillRgb),
          `${mode} white text on --mv-primary-fill`,
        ).toBeGreaterThanOrEqual(WCAG_NORMAL_TEXT_RATIO);
        expect(
          contrastRatio(primaryFillRgb, cardBg),
          `${mode} --mv-primary-fill vs card`,
        ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

        // Focus ring: must resolve to solid >= 2px outline AND >= 3.0:1 against card & tonal surfaces
        const focusProbe = document.createElement("button");
        focusProbe.style.outline = "var(--mv-focus-ring)";
        probeRoot.appendChild(focusProbe);
        try {
          const focusStyle = getComputedStyle(focusProbe);
          expect(focusStyle.outlineStyle, `${mode} --mv-focus-ring style`).toBe("solid");
          expect(
            Number.parseFloat(focusStyle.outlineWidth),
            `${mode} --mv-focus-ring width`,
          ).toBeGreaterThanOrEqual(2);
          const focusRgba = parseRgba(focusStyle.outlineColor);
          const focusOpacity = parseOpacity(focusStyle.opacity);
          expect(
            contrastRatio(compositeOver(focusRgba, cardBg, focusOpacity), cardBg),
            `${mode} --mv-focus-ring vs card`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          expect(
            contrastRatio(compositeOver(focusRgba, tonalBg, focusOpacity), tonalBg),
            `${mode} --mv-focus-ring vs tonal`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
        } finally {
          focusProbe.remove();
        }

        // --mv-border-strong > --mv-divider, and --mv-control-border meets WCAG 1.4.11 >= 3.0:1 in Light & Dark
        const dividerProbe = document.createElement("div");
        dividerProbe.style.borderTop = "1px solid var(--mv-divider)";
        const strongProbe = document.createElement("div");
        strongProbe.style.borderTop = "1px solid var(--mv-border-strong)";
        const controlProbe = document.createElement("div");
        controlProbe.style.borderTop = "1px solid var(--mv-control-border)";
        probeRoot.append(dividerProbe, strongProbe, controlProbe);
        try {
          const dividerStyle = getComputedStyle(dividerProbe);
          const strongStyle = getComputedStyle(strongProbe);
          const controlStyle = getComputedStyle(controlProbe);
          expect(dividerStyle.borderTopStyle, `${mode} --mv-divider style`).toBe("solid");
          expect(strongStyle.borderTopStyle, `${mode} --mv-border-strong style`).toBe("solid");
          expect(controlStyle.borderTopStyle, `${mode} --mv-control-border style`).toBe("solid");
          const dividerRgba = parseRgba(dividerStyle.borderTopColor);
          const strongRgba = parseRgba(strongStyle.borderTopColor);
          const controlRgba = parseRgba(controlStyle.borderTopColor);
          expect(dividerRgba[3], `${mode} --mv-divider alpha`).toBeGreaterThan(0);
          expect(strongRgba[3], `${mode} --mv-border-strong alpha`).toBeGreaterThan(0);
          expect(controlRgba[3], `${mode} --mv-control-border alpha`).toBeGreaterThan(0);
          expect(
            contrastRatio(compositeOver(strongRgba, cardBg), cardBg),
            `${mode} --mv-border-strong > --mv-divider`,
          ).toBeGreaterThan(contrastRatio(compositeOver(dividerRgba, cardBg), cardBg));
          expect(
            contrastRatio(compositeOver(controlRgba, cardBg), cardBg),
            `${mode} --mv-control-border vs card`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          expect(
            contrastRatio(compositeOver(controlRgba, tonalBg), tonalBg),
            `${mode} --mv-control-border vs tonal`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
        } finally {
          dividerProbe.remove();
          strongProbe.remove();
          controlProbe.remove();
        }

        // Outer 3px card edge stripes are suppressed across all card tones in favor of circular icon badges + semantic chips.
        for (const tone of [
          "tone-blue",
          "tone-amber",
          "tone-red",
          "tone-grey",
          "tone-green",
        ] as const) {
          const card = queryRequired(probeRoot, `ha-card.${tone}`, `${mode} card tone`);
          expect(
            getComputedStyle(card, "::before").content,
            `${mode} ha-card.${tone}::before suppressed`,
          ).toBe("none");
        }

        // All 8 circular tinted .mv-icon-badge tones render visibly and meet >= 3.0:1 icon contrast against badge fill.
        for (const [tone] of ICON_BADGE_PROBE_TONES) {
          const badge = queryRequired(
            probeRoot,
            `.mv-icon-badge[data-badge-tone="${tone}"]`,
            `${mode} icon badge`,
          );
          const badgeStyle = getComputedStyle(badge);
          assertVisibleBox(badge, badgeStyle, `${mode} .mv-icon-badge (${tone})`);
          expect(badgeStyle.borderRadius, `${mode} .mv-icon-badge (${tone}) circular`).toBe("50%");
          const badgeIcon = queryRequired(badge, "ha-icon", `${mode} .mv-icon-badge (${tone})`);
          const badgeBg = renderedBackground(badge, cardBg, greenCard);
          const iconRgb = renderedForeground(badgeIcon, cardBg, greenCard);
          expect(
            contrastRatio(iconRgb, badgeBg),
            `${mode} .mv-icon-badge (${tone}) icon vs badge fill`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
        }

        // All 7 semantic header .mv-chip tones meet >= 4.5:1 text contrast and >= 3.0:1 icon contrast against chip fill.
        for (const [tone] of HEADER_CHIP_PROBE_TONES) {
          const chip = queryRequired(
            probeRoot,
            `.mv-chip[data-chip-tone="${tone}"]`,
            `${mode} header chip`,
          );
          const chipBg = renderedBackground(chip, cardBg, greenCard);
          const chipLabel = queryRequired(
            chip,
            ".mv-chip-probe-label",
            `${mode} .mv-chip (${tone})`,
          );
          assertTextContrast(chipLabel, cardBg, `${mode} .mv-chip (${tone}) label`, greenCard);
          const chipIcon = queryRequired(chip, "ha-icon", `${mode} .mv-chip (${tone})`);
          const chipIconRgb = renderedForeground(chipIcon, cardBg, greenCard);
          expect(
            contrastRatio(chipIconRgb, chipBg),
            `${mode} .mv-chip (${tone}) icon vs chip fill`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
        }

        // All 3 .mv-alert-row severity rows: solid >= 3px start stripe >= 3.0:1 vs card & tinted row fill,
        // icon >= 3.0:1 vs row fill, title & detail text >= 4.5:1 vs row fill.
        for (const [sev] of ALERT_PROBE_ROWS) {
          const row = queryRequired(probeRoot, `.mv-alert-row.${sev}`, `${mode} alert row`);
          const rowStyle = getComputedStyle(row);
          expect(rowStyle.borderInlineStartStyle, `${mode} .mv-alert-row.${sev} border style`).toBe(
            "solid",
          );
          expect(
            Number.parseFloat(rowStyle.borderInlineStartWidth),
            `${mode} .mv-alert-row.${sev} border width`,
          ).toBeGreaterThanOrEqual(3);

          const rowBg = renderedBackground(row, cardBg, greenCard);
          const stripeRgb = renderedBorderColor(
            row,
            rowStyle.borderInlineStartColor,
            cardBg,
            greenCard,
          );
          expect(
            contrastRatio(stripeRgb, cardBg),
            `${mode} .mv-alert-row.${sev} stripe vs card`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          expect(
            contrastRatio(stripeRgb, rowBg),
            `${mode} .mv-alert-row.${sev} stripe vs row fill`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

          const icon = queryRequired(row, ".mv-alert-row-icon", `${mode} .mv-alert-row.${sev}`);
          const iconRgb = renderedForeground(icon, cardBg, greenCard);
          expect(
            contrastRatio(iconRgb, rowBg),
            `${mode} .mv-alert-row.${sev} icon`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

          for (const part of ["title", "detail"] as const) {
            const textEl = queryRequired(
              row,
              `.mv-alert-row-${part}`,
              `${mode} .mv-alert-row.${sev}`,
            );
            assertTextContrast(textEl, cardBg, `${mode} .mv-alert-row.${sev} ${part}`, greenCard);
          }
        }
      }
    } finally {
      wrap.remove();
    }
  });
});
