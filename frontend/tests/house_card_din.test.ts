import { describe, expect, it, vi } from "vitest";

import { MeltemHouseControlCard } from "../src/cards/house/house-card.ts";
import type { VentilationLevelReached } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import { makeHousePayload, makeHouseUnit, makeVentilationConcept } from "./helpers/fixtures.ts";
import { captureEvents, makeSubHass } from "./helpers/hass.ts";
import {
  CARD_TAG,
  mountHouse,
  queryAll,
  queryEl,
  requireButton,
  requireEl,
} from "./helpers/house_card.ts";

defineElementOnce(CARD_TAG, MeltemHouseControlCard);

describe("<meltem-house-control-card> DIN 1946-6 ventilation concept", () => {
  it("renders nothing when ventilation_concept is unconfigured (null)", async () => {
    const { hass } = makeSubHass(makeHousePayload({ ventilation_concept: null }));
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-house-kpis")).not.toBeNull();
    });
    expect(queryEl(card, ".hc-din-disclosure")).toBeNull();
  });

  it("renders collapsible formula-based DIN disclosure with accessible summary, native progress, 4 stages, and more-info trigger", async () => {
    const { hass } = makeSubHass(
      makeHousePayload({
        ventilation_concept: makeVentilationConcept(),
      }),
    );
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".hc-din-disclosure")).not.toBeNull();
    });

    const details = requireEl<HTMLDetailsElement>(card, "details.hc-din-disclosure");
    expect(details.open).toBe(false);

    const summary = requireEl(card, ".hc-din-summary");
    expect(summary.querySelectorAll("h1, h2, h3, h4, h5, h6")).toHaveLength(0);
    expect(summary.querySelector(".hc-din-title-icon")?.getAttribute("icon")).toBe(
      "mdi:home-analytics",
    );
    expect(summary.querySelector(".hc-din-title")?.textContent?.trim()).toBe(
      "DIN 1946-6 ventilation concept",
    );
    expect(summary.querySelector(".hc-din-level-badge")?.textContent).toContain("Reduced");
    expect(summary.querySelector(".hc-din-summary-cov")?.textContent).toBe("87% of nominal");

    // Native <progress> follows accessibility rules: no tabindex, no fallback text, has aria-label.
    const progress = requireEl<HTMLProgressElement>(card, "progress.hc-din-progress");
    expect(progress.value).toBe(87);
    expect(progress.max).toBe(100);
    expect(progress.hasAttribute("tabindex")).toBe(false);
    expect(progress.textContent).toBe("");
    expect(progress.getAttribute("aria-label")).toBe(
      "DIN 1946-6 ventilation concept: 87% of nominal",
    );
    expect(progress.classList.contains("tone-neutral")).toBe(true);

    // 4-stage target grid highlights currently reached RL stage with checkmark + aria-current.
    const stages = queryAll(card, ".hc-din-stage");
    expect(stages).toHaveLength(4);
    expect(stages.map((el) => el.getAttribute("data-stage"))).toEqual(["fl", "rl", "nl", "il"]);
    expect(stages[1].classList.contains("is-current")).toBe(true);
    expect(stages[1].getAttribute("aria-current")).toBe("step");
    expect(stages[1].querySelector(".hc-din-stage-check")?.getAttribute("icon")).toBe("mdi:check");
    expect(stages[0].classList.contains("is-current")).toBe(false);
    expect(stages[0].querySelector(".hc-din-stage-check")).toBeNull();

    // Formula source metadata, disclaimer, and no area-range note.
    expect(requireEl(card, ".hc-din-source").textContent).toBe("DIN 1946-6 area formula (120 m²)");
    expect(queryEl(card, ".hc-din-area-note")).toBeNull();
    expect(requireEl(card, ".hc-din-disclaimer").textContent).toContain("Orientation only");
    expect(queryEl(card, ".hc-din-waiting")).toBeNull();
    expect(queryEl(card, ".hc-din-ach-block")).toBeNull();

    // Clicking the entity-backed coverage button dispatches hass-more-info.
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    requireButton(card, ".hc-din-entity-btn").click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.meltem_gateway_din_ventilation_coverage",
    ]);
  });

  it("supports planner-only partial targets with FL coverage fallback, mixed source with out-of-range area note, and no entity_id", async () => {
    const { hass, push } = makeSubHass(
      makeHousePayload({
        ventilation_concept: makeVentilationConcept({
          source: "planner",
          living_area_m2: null,
          moisture_protection_m3h: 45,
          reduced_m3h: null,
          nominal_m3h: null,
          intensive_m3h: null,
          current_airflow_m3h: 50,
          moisture_protection_coverage_pct: 111.1,
          nominal_coverage_pct: null,
          level_reached: "moisture_protection",
          entity_id: null,
        }),
      }),
    );
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".hc-din-disclosure")).not.toBeNull();
    });

    expect(requireEl(card, ".hc-din-summary-cov").textContent).toBe("111% of moisture prot.");
    expect(requireEl<HTMLProgressElement>(card, ".hc-din-progress").value).toBe(100);
    expect(queryAll(card, ".hc-din-stage")).toHaveLength(1);
    expect(requireEl(card, '.hc-din-stage[data-stage="fl"]').classList.contains("is-current")).toBe(
      true,
    );
    expect(requireEl(card, ".hc-din-source").textContent).toBe("Custom planner values");
    expect(queryEl(card, ".hc-din-entity-btn")).toBeNull();
    expect(requireEl(card, ".hc-din-progress-label").textContent).toBe("111% of moisture prot.");

    // Mixed source + area_outside_standard_range renders mixed source label and area range warning note.
    push(
      makeHousePayload({
        ventilation_concept: makeVentilationConcept({
          source: "mixed",
          living_area_m2: 260,
          area_outside_standard_range: true,
        }),
      }),
    );
    await card.updateComplete;
    expect(requireEl(card, ".hc-din-source").textContent).toBe(
      "DIN 1946-6 (260 m²) + planner overrides",
    );
    expect(requireEl(card, ".hc-din-area-note").textContent).toContain("30–210 m²");
  });

  it("applies exact semantic tones across all 5 DIN level_reached states", async () => {
    const cases: ReadonlyArray<{
      readonly level: VentilationLevelReached;
      readonly badgeClass: string | null;
      readonly progressClass: string;
    }> = [
      { level: "below_moisture_protection", badgeClass: "is-warn", progressClass: "tone-warn" },
      { level: "moisture_protection", badgeClass: "is-info", progressClass: "tone-info" },
      { level: "reduced", badgeClass: null, progressClass: "tone-neutral" },
      { level: "nominal", badgeClass: "is-ok", progressClass: "tone-ok" },
      { level: "intensive", badgeClass: "is-ok", progressClass: "tone-ok" },
    ];

    const { hass, push } = makeSubHass(
      makeHousePayload({
        ventilation_concept: makeVentilationConcept({ level_reached: cases[0].level }),
      }),
    );
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".hc-din-disclosure")).not.toBeNull();
    });

    for (const tc of cases) {
      push(
        makeHousePayload({
          ventilation_concept: makeVentilationConcept({ level_reached: tc.level }),
        }),
      );
      await card.updateComplete;
      const badge = requireEl(card, ".hc-din-level-badge");
      if (tc.badgeClass) {
        expect(badge.classList.contains(tc.badgeClass)).toBe(true);
      } else {
        expect(badge.classList.contains("is-warn")).toBe(false);
        expect(badge.classList.contains("is-info")).toBe(false);
        expect(badge.classList.contains("is-ok")).toBe(false);
      }
      expect(requireEl(card, ".hc-din-progress").classList.contains(tc.progressClass)).toBe(true);
    }
  });

  it("handles incomplete totals (null level/flow) and sustained under-ventilation banner", async () => {
    const { hass, push } = makeSubHass(
      makeHousePayload({
        ventilation_concept: makeVentilationConcept({
          current_airflow_m3h: null,
          moisture_protection_coverage_pct: null,
          nominal_coverage_pct: null,
          level_reached: null,
          covers_moisture_protection: null,
          covers_nominal: null,
        }),
      }),
    );
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".hc-din-disclosure")).not.toBeNull();
    });

    const badge = requireEl(card, ".hc-din-level-badge");
    expect(badge.classList.contains("is-muted")).toBe(true);
    expect(badge.textContent).toContain("Waiting");
    expect(queryEl(card, ".hc-din-summary-cov")).toBeNull();
    expect(queryEl(card, "progress.hc-din-progress")).toBeNull();
    expect(requireEl(card, ".hc-din-waiting").textContent).toContain(
      "Waiting for complete airflow readings from all units.",
    );
    // Entity button still allows inspecting the entity even while totals are pending.
    expect(requireButton(card, ".hc-din-entity-btn").textContent).toContain("Open details");

    // Sustained under-ventilation banner appears when hint is true and hours are finite.
    push(
      makeHousePayload({
        ventilation_concept: makeVentilationConcept({
          current_airflow_m3h: 20,
          nominal_coverage_pct: 16.6,
          level_reached: "below_moisture_protection",
          below_moisture_protection_hours: 6.5,
          under_ventilation_hint: true,
        }),
      }),
    );
    await card.updateComplete;
    const warning = requireEl(card, ".hc-din-body .mv-alert-row.sev-warning");
    expect(warning.textContent).toContain("Below moisture protection for 6.5 h");
  });

  it("renders room air-change-rate chips with optional room navigation and German locale formatting", async () => {
    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    const { hass, push } = makeSubHass(
      makeHousePayload({
        ventilation_concept: makeVentilationConcept({
          area_outside_standard_range: true,
          below_moisture_protection_hours: 4.5,
          under_ventilation_hint: true,
        }),
        units: [
          makeHouseUnit({ key: "slave_2", name: "Living", air_change_rate: 0.45 }),
          makeHouseUnit({ key: "slave_3", name: "Bedroom", air_change_rate: null }),
          makeHouseUnit({ key: "slave_4", name: "Bath", air_change_rate: 1.2 }),
        ],
      }),
    );
    const card = mountHouse({ show_header: true, room_navigation_enabled: false }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".hc-din-ach-block")).not.toBeNull();
    });

    // Standalone card renders static non-interactive ACH chips.
    expect(requireEl(card, ".hc-din-ach-heading").textContent).toBe("Room air change rates");
    const staticChips = queryAll(card, ".hc-din-ach-chips span.hc-din-ach-chip");
    expect(staticChips).toHaveLength(2);
    expect(staticChips[0].textContent).toContain("Living: 0.45\u00a0h⁻¹");
    expect(staticChips[1].textContent).toContain("Bath: 1.20\u00a0h⁻¹");

    // Enabling room navigation turns ACH chips into clickable navigation buttons.
    card.setConfig({ show_header: true, room_navigation_enabled: true });
    await card.updateComplete;
    const nav = captureEvents<{ replace: boolean }>(window, "location-changed");
    const navBtns = queryAll<HTMLButtonElement>(card, ".hc-din-ach-chips button.hc-din-ach-chip");
    expect(navBtns).toHaveLength(2);
    navBtns[0].click();
    expect(nav.events).toHaveLength(1);
    expect(window.location.pathname).toBe("/meltem-ventilation/room-slave_2");

    // German locale rendering across all DIN strings and numeric formats.
    card.setConfig({ show_header: true, language: "de" });
    push(
      makeHousePayload({
        language: "de",
        ventilation_concept: makeVentilationConcept({
          living_area_m2: 120,
          area_outside_standard_range: true,
          below_moisture_protection_hours: 4.5,
          under_ventilation_hint: true,
        }),
        units: [
          makeHouseUnit({ key: "slave_2", name: "Wohnzimmer", air_change_rate: 0.45 }),
          makeHouseUnit({ key: "slave_3", name: "Schlafzimmer", air_change_rate: null }),
        ],
      }),
    );
    await card.updateComplete;
    expect(requireEl(card, ".hc-din-title").textContent?.trim()).toBe("DIN 1946-6 Lüftungskonzept");
    expect(requireEl(card, ".hc-din-level-badge").textContent).toContain("Reduziert");
    expect(requireEl(card, ".hc-din-summary-cov").textContent).toBe("87\u00a0% Nennlüftung");
    expect(requireEl(card, '.hc-din-stage[data-stage="fl"] .hc-din-stage-val').textContent).toBe(
      "36,1\u00a0m³/h",
    );
    expect(requireEl(card, ".hc-din-source").textContent).toBe(
      "DIN-1946-6-Flächenformel (120\u00a0m²)",
    );
    expect(requireEl(card, ".hc-din-area-note").textContent).toContain("30–210-m²-Formelbereichs");
    expect(requireEl(card, ".hc-din-body .mv-alert-row.sev-warning").textContent).toContain(
      "Seit 4,5\u00a0Std. unter Feuchteschutz",
    );
    expect(requireEl(card, ".hc-din-ach-heading").textContent).toBe("Luftwechselraten pro Raum");
    expect(requireEl(card, ".hc-din-ach-chip").textContent).toContain("Wohnzimmer: 0,45\u00a0h⁻¹");
    expect(requireEl(card, ".hc-din-disclaimer").textContent).toContain("Nur zur Orientierung");
  });

  it("includes ventilation_concept.entity_id in _watchKey for HA state reactivity", async () => {
    const entityId = "sensor.meltem_gateway_din_ventilation_coverage";
    const { hass } = makeSubHass(
      makeHousePayload({
        ventilation_concept: makeVentilationConcept({ entity_id: entityId }),
      }),
    );
    const hassBefore = {
      ...hass,
      states: {
        [entityId]: {
          entity_id: entityId,
          state: "87.4",
          attributes: {},
          last_changed: "2026-12-22T20:00:00Z",
          last_updated: "2026-12-22T20:00:00Z",
        },
      },
    };
    const card = mountHouse({ show_header: true }, hassBefore);
    await vi.waitFor(() => {
      expect(queryEl(card, ".hc-din-disclosure")).not.toBeNull();
    });
    const keyBefore = (card as unknown as { _watchKey(): string })._watchKey();
    card.hass = {
      ...hassBefore,
      states: {
        [entityId]: {
          ...hassBefore.states[entityId],
          state: "95.0",
          last_updated: "2026-12-22T20:05:00Z",
        },
      },
    };
    await card.updateComplete;
    const keyAfter = (card as unknown as { _watchKey(): string })._watchKey();
    expect(keyBefore).not.toBe(keyAfter);
  });
});
