import { html, LitElement } from "lit";
import { describe, expect, it } from "vitest";
import { commands } from "vitest/browser";

import type { MeltemClimateChartCard } from "../../src/cards/climate_chart/climate-chart-card.ts";
import type { MeltemClimateMatrixCard } from "../../src/cards/climate_matrix/climate-matrix-card.ts";
import type { MeltemCrossVentilationCard } from "../../src/cards/cross_vent/cross-vent-card.ts";
import type { MeltemFilterMaintenanceCard } from "../../src/cards/filters/filter-maintenance-card.ts";
import type { MeltemHouseControlCard } from "../../src/cards/house/house-card.ts";
import type { MeltemHeatRecoveryCard } from "../../src/cards/hrv/hrv-card.ts";
import type { MeltemRoomCard } from "../../src/cards/room/room-card.ts";
import type { MeltemSystemHealthCard } from "../../src/cards/system_health/system-health-card.ts";
import type { MeltemUnitSettingsCard } from "../../src/cards/unit_settings/unit-settings-card.ts";
import type { RoomOverviewPayload } from "../../src/generated/ws_types.ts";
import { defineElementOnce } from "../../src/registry.ts";
import {
  MV_ALERT_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_STATUS_TONE_STYLES,
  MV_TOKENS,
} from "../../src/styles/tokens.ts";
import {
  makeFilterMaintenanceItem,
  makeFilterMaintenancePayload,
  makeSettingField,
  makeSystemHealthCumulative,
  makeSystemHealthGateway,
  makeSystemHealthPayload,
  makeSystemHealthUnit,
} from "../helpers/fixtures.ts";
import {
  applyHaTheme,
  assertTooltipClearance,
  compositeOver,
  contrastRatio,
  makeBrowserChartMeta,
  makeBrowserCrossVentPayload,
  makeBrowserHass,
  makeBrowserHousePayload,
  makeBrowserMatrixPayload,
  makeBrowserRoomPayload,
  makeBrowserUnitSettingsPayload,
  mountCard,
  parseRgba,
  setupBrowserSuite,
  TEST_NOW_MS,
} from "./browser_helpers.ts";

setupBrowserSuite();

describe("Meltem accessibility, motion, touch clearance & WCAG 2.1 AA contrast in real Chromium", () => {
  it("cards respect prefers-reduced-motion: reduce in real Chromium", async () => {
    await commands.setReducedMotion("reduce");
    try {
      expect(window.matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(true);

      // 1. Heat recovery schematic stops continuous SVG airstream flow animations.
      const hrv = await mountCard<MeltemHeatRecoveryCard>({
        tag: "mv-browser-hrv-card",
        width: 760,
        height: 900,
        config: { unit: "slave_2", show_header: true },
        hass: makeBrowserHass(makeBrowserRoomPayload()),
        waitForSelector: ".mv-hrv-stream-flow",
      });
      for (const pathEl of Array.from(
        hrv.card.shadowRoot?.querySelectorAll<SVGElement>(".mv-hrv-stream-flow") ?? [],
      )) {
        expect(getComputedStyle(pathEl).animationName).toBe("none");
      }
      hrv.cleanup();

      // 2. Loading skeleton disables shimmer animations under reduced motion.
      const skel = await mountCard<MeltemRoomCard>({
        tag: "mv-browser-room-card",
        width: 360,
        height: 900,
        config: { unit: "slave_2", show_header: true },
        hass: makeBrowserHass(
          () =>
            new Promise<RoomOverviewPayload>(() => {
              // Keep card in loading skeleton state.
            }),
        ),
        waitForSelector: ".mv-skel-box",
      });
      const skelBox = skel.card.shadowRoot!.querySelector<HTMLElement>(".mv-skel-box")!;
      expect(getComputedStyle(skelBox).animationName).toBe("none");
      skel.cleanup();
    } finally {
      await commands.setReducedMotion("no-preference");
    }
  });

  it("enforces >= 24px touch hitboxes and 0px <mv-tooltip> (-7px halo) overlap across all 7 tooltip-bearing cards at 360px and 412px", async () => {
    const sampleChartMeta = makeBrowserChartMeta({
      humidity_starting_point: 55,
      co2_starting_point: 900,
    });
    const sampleUnitSettings = makeBrowserUnitSettingsPayload({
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
    });

    for (const width of [360, 412] as const) {
      // 1. Room card (full with write badge + sensor control + REAL HRV temperature_spread_too_small + dehumidify tooltips)
      const room = await mountCard<MeltemRoomCard>({
        tag: "mv-browser-room-card",
        width,
        height: 1000,
        config: { unit: "slave_2", layout: "full", show_header: true, show_kpis: true },
        hass: makeBrowserHass(
          makeBrowserRoomPayload({
            write_status: "mismatch",
            write_status_detail: "Readback differed from target.",
            heat_recovery_efficiency: null,
            heat_recovery_status: "temperature_spread_too_small",
          }),
        ),
        waitForSelector: ".mv-room-name",
      });
      // Verify at least 3 tooltips are actually rendered (write/sensor + dehumidify + HRV status tooltip).
      assertTooltipClearance(`room@${width}`, room.card.shadowRoot, 3);
      room.cleanup();

      // 2. House card (incomplete totals tooltip)
      const house = await mountCard<MeltemHouseControlCard>({
        tag: "mv-browser-house-card",
        width,
        height: 1000,
        config: { show_header: true, cross_ventilation_path: "cross-ventilation" },
        hass: makeBrowserHass(
          makeBrowserHousePayload({ totals_complete: false, unknown_units: ["Bad"] }),
        ),
        waitForSelector: ".mv-cross-banner",
      });
      assertTooltipClearance(`house@${width}`, house.card.shadowRoot);
      house.cleanup();

      // 3. Cross-ventilation card (balance switch tooltip + unit write-badge tooltip)
      const cv = await mountCard<MeltemCrossVentilationCard>({
        tag: "mv-browser-cross-vent-card",
        width,
        height: 1000,
        config: { show_header: true },
        hass: makeBrowserHass(
          makeBrowserCrossVentPayload({
            units: makeBrowserCrossVentPayload().units.map((u, idx) =>
              idx === 0
                ? {
                    ...u,
                    write_status: "mismatch" as const,
                    write_status_detail: "Readback differed.",
                  }
                : u,
            ),
          }),
        ),
        waitForSelector: ".mv-cv-preview",
      });
      assertTooltipClearance(`cross_vent@${width}`, cv.card.shadowRoot, 2);
      cv.cleanup();

      // 4. HRV card (schematic core efficiency + dehumidification tooltips)
      const hrv = await mountCard<MeltemHeatRecoveryCard>({
        tag: "mv-browser-hrv-card",
        width,
        height: 1000,
        config: { unit: "slave_2", show_header: true },
        hass: makeBrowserHass(makeBrowserRoomPayload()),
        waitForSelector: ".mv-hrv-svg",
      });
      assertTooltipClearance(`hrv@${width}`, hrv.card.shadowRoot, 2);
      hrv.cleanup();

      // 5. Climate chart card (legend ΔT tooltip on temperature tab)
      const chart = await mountCard<MeltemClimateChartCard>({
        tag: "mv-browser-climate-chart-card",
        width,
        height: 1000,
        config: { unit: "slave_2", default_metric: "temp", default_range: "24h" },
        hass: makeBrowserHass(async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") return sampleChartMeta;
          return {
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
        }),
        waitForSelector: ".mc-plot-wrap",
      });
      assertTooltipClearance(`climate_chart@${width}`, chart.card.shadowRoot);
      chart.cleanup();

      // 6. Unit settings card (curve write-status tooltip when expanded)
      const us = await mountCard<MeltemUnitSettingsCard>({
        tag: "mv-browser-unit-settings-card",
        width,
        height: 1000,
        config: { unit: "slave_2", show_header: true, default_expand_curves: true },
        hass: makeBrowserHass(sampleUnitSettings),
        waitForSelector: ".us-curve-svg",
      });
      assertTooltipClearance(`unit_settings@${width}`, us.card.shadowRoot);
      us.cleanup();

      // 7. Climate matrix card (dehumidification tooltips next to compact mobile cells)
      const mat = await mountCard<MeltemClimateMatrixCard>({
        tag: "mv-browser-climate-matrix-card",
        width,
        height: 1000,
        config: { show_header: true, room_navigation_enabled: true },
        hass: makeBrowserHass(
          makeBrowserMatrixPayload({
            units: makeBrowserMatrixPayload().units.slice(0, 2),
          }),
        ),
        waitForSelector: ".cm-row",
      });
      assertTooltipClearance(`climate_matrix@${width}`, mat.card.shadowRoot, 2);
      mat.cleanup();
    }
  });

  it("enforces WCAG 2.1 AA contrast ratios in Light and Dark Home Assistant themes", async () => {
    for (const dark of [false, true] as const) {
      const mode = dark ? "Dark" : "Light";

      // 1. Cross-vent card: primary CTA, switch ON track/thumb, tinted suggestion detail text
      const cv = await mountCard<MeltemCrossVentilationCard>({
        tag: "mv-browser-cross-vent-card",
        width: 1280,
        hostWidth: 1080,
        dark,
        config: { show_header: true },
        hass: makeBrowserHass(
          makeBrowserCrossVentPayload({
            language: "en",
            outdoor_air_temperature: 17.0,
            active_cross_ventilation: {
              active: true,
              supply_units: ["Wohnzimmer"],
              extract_units: ["Bad"],
              supply_flow: 40,
              extract_flow: 40,
            },
            units: makeBrowserCrossVentPayload().units.map((u, idx) => ({
              ...u,
              extract_air_temperature: idx === 0 ? 25.5 : 21.5,
            })),
          }),
          "en",
        ),
        waitForSelector: ".mv-cross-banner",
      });

      const primaryBtn = cv.card.shadowRoot!.querySelector<HTMLElement>(".mv-btn-primary")!;
      const pBg = compositeOver(parseRgba(getComputedStyle(primaryBtn).backgroundColor), cv.cardBg);
      const pFg = compositeOver(parseRgba(getComputedStyle(primaryBtn).color), pBg);
      expect(contrastRatio(pFg, pBg), `${mode} .mv-btn-primary text`).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(pBg, cv.cardBg),
        `${mode} .mv-btn-primary vs card`,
      ).toBeGreaterThanOrEqual(3.0);

      const swBtn = cv.card.shadowRoot!.querySelector<HTMLElement>(".mv-cv-balance-btn.is-active")!;
      const swTrack = swBtn.querySelector<HTMLElement>(".mv-cv-switch-track")!;
      const swThumb = swBtn.querySelector<HTMLElement>(".mv-cv-switch-thumb")!;
      const swBtnBg = compositeOver(parseRgba(getComputedStyle(swBtn).backgroundColor), cv.cardBg);
      const swTrackBg = compositeOver(
        parseRgba(getComputedStyle(swTrack).backgroundColor),
        swBtnBg,
      );
      const swThumbBg = compositeOver(
        parseRgba(getComputedStyle(swThumb).backgroundColor),
        swTrackBg,
      );
      expect(
        contrastRatio(swTrackBg, swBtnBg),
        `${mode} switch ON track vs btn`,
      ).toBeGreaterThanOrEqual(3.0);
      expect(
        contrastRatio(swThumbBg, swTrackBg),
        `${mode} switch ON thumb vs track`,
      ).toBeGreaterThanOrEqual(3.0);

      const sugBtn = cv.card.shadowRoot?.querySelector<HTMLElement>(".mv-cv-suggestion-btn");
      const sugDetail = sugBtn?.querySelector<HTMLElement>(".mv-cv-suggestion-detail");
      if (sugBtn && sugDetail) {
        const sugBg = compositeOver(parseRgba(getComputedStyle(sugBtn).backgroundColor), cv.cardBg);
        const sugFg = compositeOver(parseRgba(getComputedStyle(sugDetail).color), sugBg);
        expect(
          contrastRatio(sugFg, sugBg),
          `${mode} .mv-cv-suggestion-detail`,
        ).toBeGreaterThanOrEqual(4.5);
      }
      cv.cleanup();

      // 2. Filter maintenance bars: .soon and .ok >= 3.0:1 against .fm-bar-track (schema-valid fixture!)
      const fm = await mountCard<MeltemFilterMaintenanceCard>({
        tag: "mv-browser-filter-maintenance-card",
        width: 1280,
        hostWidth: 480,
        dark,
        config: { show_header: true },
        hass: makeBrowserHass(
          makeFilterMaintenancePayload({
            filters: [
              makeFilterMaintenanceItem({
                name: "Living",
                days_until_filter_change: 18,
                operating_hours: 1200,
                fan_motor_hours: 1100,
                operating_hours_entity_id: "sensor.h1",
              }),
              makeFilterMaintenanceItem({
                name: "Bedroom",
                profile_label: "M-WRG-II (-F)",
                days_until_filter_change: 140,
                navigation_path: "room-slave-3",
              }),
            ],
          }),
          "en",
        ),
        waitForSelector: ".fm-bar-fill.soon",
      });
      const track = fm.card.shadowRoot!.querySelector<HTMLElement>(".fm-bar-track")!;
      const trackBg = compositeOver(parseRgba(getComputedStyle(track).backgroundColor), fm.cardBg);
      const soonRgb = compositeOver(
        parseRgba(
          getComputedStyle(fm.card.shadowRoot!.querySelector<HTMLElement>(".fm-bar-fill.soon")!)
            .backgroundColor,
        ),
        trackBg,
      );
      const okRgb = compositeOver(
        parseRgba(
          getComputedStyle(fm.card.shadowRoot!.querySelector<HTMLElement>(".fm-bar-fill.ok")!)
            .backgroundColor,
        ),
        trackBg,
      );
      expect(contrastRatio(soonRgb, trackBg), `${mode} .fm-bar-fill.soon`).toBeGreaterThanOrEqual(
        3.0,
      );
      expect(contrastRatio(okRgb, trackBg), `${mode} .fm-bar-fill.ok`).toBeGreaterThanOrEqual(3.0);
      fm.cleanup();

      // 3. System health: warn KPI tile text/dot and stale dot (schema-valid fixture!)
      const sh = await mountCard<MeltemSystemHealthCard>({
        tag: "mv-browser-system-health-card",
        width: 1280,
        hostWidth: 900,
        dark,
        config: { show_header: true, room_navigation_enabled: true },
        hass: makeBrowserHass(
          makeSystemHealthPayload({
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
                name: "Living",
                data_health_stale: true,
                read_groups: [],
                recent_writes: [],
                entities: {},
              }),
            ],
            cumulative: makeSystemHealthCumulative(),
          }),
          "en",
        ),
        waitForSelector: ".mv-kpi-tile.is-warn",
      });

      const warnTile = sh.card.shadowRoot!.querySelector<HTMLElement>(".mv-kpi-tile.is-warn")!;
      const warnTileBg = compositeOver(
        parseRgba(getComputedStyle(warnTile).backgroundColor),
        sh.cardBg,
      );
      const warnSubFg = compositeOver(
        parseRgba(getComputedStyle(warnTile.querySelector<HTMLElement>(".sh-kpi-sub")!).color),
        warnTileBg,
      );
      expect(
        contrastRatio(warnSubFg, warnTileBg),
        `${mode} .mv-kpi-tile.is-warn .sh-kpi-sub`,
      ).toBeGreaterThanOrEqual(4.5);

      const warnDotRgb = compositeOver(
        parseRgba(
          getComputedStyle(warnTile.querySelector<HTMLElement>(".sh-kpi-dot.warn")!)
            .backgroundColor,
        ),
        warnTileBg,
      );
      expect(
        contrastRatio(warnDotRgb, warnTileBg),
        `${mode} .sh-kpi-dot.warn`,
      ).toBeGreaterThanOrEqual(3.0);

      const staleDotRgb = compositeOver(
        parseRgba(
          getComputedStyle(sh.card.shadowRoot!.querySelector<HTMLElement>(".sh-dot.stale")!)
            .backgroundColor,
        ),
        sh.cardBg,
      );
      expect(contrastRatio(staleDotRgb, sh.cardBg), `${mode} .sh-dot.stale`).toBeGreaterThanOrEqual(
        3.0,
      );
      sh.cleanup();

      // 4. Climate chart multi-room palette: all 8 room colors + threshold >= 3.0:1 vs plot bg, room-6 != room-1
      const cc = await mountCard<MeltemClimateChartCard>({
        tag: "mv-browser-climate-chart-card",
        width: 1280,
        hostWidth: 760,
        dark,
        config: { scope: "room", unit: "slave_2", default_metric: "temp" },
        hass: makeBrowserHass(
          async (msg) =>
            msg.type === "meltem_ventilation/climate_history_meta"
              ? makeBrowserChartMeta({
                  language: "en",
                  name: "Living",
                  humidity_starting_point: 55,
                  co2_starting_point: 900,
                  entities: { extract_air_temperature: "sensor.living_t" },
                  live: { extract_air_temperature: 21.8 },
                  available_units: [],
                })
              : {},
          "en",
        ),
        waitForSelector: "ha-card",
      });
      const ccStyle = getComputedStyle(cc.card);
      const probeBg = compositeOver(
        parseRgba(ccStyle.getPropertyValue("--mv-surface-subtle").trim()),
        cc.cardBg,
      );
      const roomColors: string[] = [];
      for (let i = 0; i < 8; i += 1) {
        const val = ccStyle.getPropertyValue(`--mc-room-${i}`).trim();
        roomColors.push(val);
        const rgb = compositeOver(parseRgba(val), probeBg);
        expect(contrastRatio(rgb, probeBg), `${mode} --mc-room-${i}`).toBeGreaterThanOrEqual(3.0);
      }
      expect(roomColors[6]).not.toBe(roomColors[1]);
      const threshRgb = compositeOver(
        parseRgba(ccStyle.getPropertyValue("--mc-color-threshold").trim()),
        probeBg,
      );
      expect(
        contrastRatio(threshRgb, probeBg),
        `${mode} --mc-color-threshold`,
      ).toBeGreaterThanOrEqual(3.0);
      cc.cleanup();
    }
  });

  it("resolves MV_TOKENS without HA root vars and enforces WCAG AA contrast on focus rings, status stripes, alert bars, and strong borders", async () => {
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
            <div class="mv-alert-stack">
              <button type="button" class="mv-alert-row sev-error">
                <span class="mv-alert-row-title">Error</span>
              </button>
              <button type="button" class="mv-alert-row sev-warning">
                <span class="mv-alert-row-title">Warning</span>
              </button>
              <button type="button" class="mv-alert-row sev-info">
                <span class="mv-alert-row-title">Info</span>
              </button>
            </div>
            <button type="button" class="mv-retry-btn">
              <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
              <span>Retry</span>
            </button>
            <button type="button" class="mv-chip">
              <span>Unit</span>
              <ha-icon class="mv-drill-icon" icon="mdi:chevron-right" aria-hidden="true"></ha-icon>
            </button>
          </ha-card>
        `;
      }
    }

    defineElementOnce("mv-browser-token-probe", MvTokenProbe);

    const wrap = document.createElement("div");
    wrap.style.cssText = "width: 360px;";
    const probe = document.createElement("mv-browser-token-probe") as LitElement;
    wrap.appendChild(probe);
    document.body.appendChild(wrap);
    await probe.updateComplete;

    // 1. Standalone fallback resolution (no HA theme variables set on :root)
    wrap.style.color = "rgb(255, 0, 255)";
    const fallbackStyle = getComputedStyle(probe);
    for (const token of [
      "--mv-border-strong",
      "--mv-warn-accent",
      "--mv-primary-accent",
      "--mv-primary-ink",
      "--mv-subtle-muted",
      "--mv-supply-accent",
      "--mv-extract-accent",
      "--mv-outdoor-accent",
      "--mv-exhaust-accent",
      "--mv-recovery-accent",
      "--mv-co2-accent",
      "--mv-voc-accent",
    ]) {
      const val = fallbackStyle.getPropertyValue(token).trim();
      expect(val, `fallback ${token}`).not.toBe("");
      const probeEl = document.createElement("span");
      probeEl.style.color = `var(${token})`;
      probe.shadowRoot!.appendChild(probeEl);
      const rgba = parseRgba(getComputedStyle(probeEl).color);
      expect(rgba[3], `fallback ${token} alpha`).toBeGreaterThan(0);
      expect(rgba.slice(0, 3), `fallback ${token} must not IACVT-inherit sentinel`).not.toEqual([
        255, 0, 255,
      ]);
      probeEl.remove();
    }
    wrap.style.color = "";

    // 2. Retry button icon sizing & polymorphic button.mv-alert-row width + alignment
    const retryIcon = probe.shadowRoot!.querySelector<HTMLElement>(".mv-retry-btn ha-icon")!;
    expect(retryIcon.getBoundingClientRect().width).toBe(15);
    expect(retryIcon.getBoundingClientRect().height).toBe(15);
    const alertBtn = probe.shadowRoot!.querySelector<HTMLButtonElement>("button.mv-alert-row")!;
    const alertBtnStyle = getComputedStyle(alertBtn);
    expect(alertBtnStyle.textAlign).toBe("start");
    expect(alertBtnStyle.cursor).toBe("pointer");
    expect(alertBtn.getBoundingClientRect().width).toBeGreaterThan(300);

    // 3. RTL drill chevron inside .mv-chip keeps both vertical optical offset and horizontal flip
    wrap.dir = "rtl";
    await probe.updateComplete;
    const chipChevron = probe.shadowRoot!.querySelector<HTMLElement>(
      '.mv-chip .mv-drill-icon[icon="mdi:chevron-right"]',
    )!;
    expect(getComputedStyle(chipChevron).transform).toBe("matrix(-1, 0, 0, 1, 0, -1)");
    wrap.dir = "ltr";

    // 4. Light & Dark WCAG 2.1 SC 1.4.11 contrast for focus ring, status stripes, alert bars, and strong borders
    for (const dark of [false, true] as const) {
      const mode = dark ? "Dark" : "Light";
      const cardBg = applyHaTheme(dark);
      await probe.updateComplete;

      // Focus ring >= 3.0:1 against card background
      const focusProbe = document.createElement("button");
      focusProbe.style.outline = "var(--mv-focus-ring)";
      probe.shadowRoot!.appendChild(focusProbe);
      const focusRgb = compositeOver(parseRgba(getComputedStyle(focusProbe).outlineColor), cardBg);
      expect(contrastRatio(focusRgb, cardBg), `${mode} --mv-focus-ring`).toBeGreaterThanOrEqual(
        3.0,
      );
      focusProbe.remove();

      // --mv-border-strong is visibly stronger than --mv-divider in both themes
      const dividerProbe = document.createElement("div");
      dividerProbe.style.borderTop = "1px solid var(--mv-divider)";
      const strongProbe = document.createElement("div");
      strongProbe.style.borderTop = "1px solid var(--mv-border-strong)";
      probe.shadowRoot!.append(dividerProbe, strongProbe);
      const dividerRgb = compositeOver(
        parseRgba(getComputedStyle(dividerProbe).borderTopColor),
        cardBg,
      );
      const strongRgb = compositeOver(
        parseRgba(getComputedStyle(strongProbe).borderTopColor),
        cardBg,
      );
      expect(
        contrastRatio(strongRgb, cardBg),
        `${mode} --mv-border-strong > --mv-divider`,
      ).toBeGreaterThan(contrastRatio(dividerRgb, cardBg));
      dividerProbe.remove();
      strongProbe.remove();

      // All 4 visible ha-card::before status tone stripes >= 3.0:1 against card background
      for (const tone of ["tone-blue", "tone-amber", "tone-red", "tone-grey"] as const) {
        const card = probe.shadowRoot!.querySelector<HTMLElement>(`ha-card.${tone}`)!;
        const stripeRgb = compositeOver(
          parseRgba(getComputedStyle(card, "::before").backgroundColor),
          cardBg,
        );
        expect(
          contrastRatio(stripeRgb, cardBg),
          `${mode} ha-card.${tone}::before`,
        ).toBeGreaterThanOrEqual(3.0);
      }

      // All 3 .mv-alert-row severity start stripes >= 3.0:1 against card background
      for (const sev of ["sev-error", "sev-warning", "sev-info"] as const) {
        const row = probe.shadowRoot!.querySelector<HTMLElement>(`.mv-alert-row.${sev}`)!;
        const stripeRgb = compositeOver(
          parseRgba(getComputedStyle(row).borderInlineStartColor),
          cardBg,
        );
        expect(
          contrastRatio(stripeRgb, cardBg),
          `${mode} .mv-alert-row.${sev}`,
        ).toBeGreaterThanOrEqual(3.0);
      }
    }

    wrap.remove();
  });
});
