import { describe, expect, it, vi } from "vitest";

import { MeltemHouseControlCard } from "../src/cards/house/house-card.ts";
import type { VentilationLevelReached } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  makeAlertItem,
  makeHousePayload,
  makeHouseUnit,
  makeVentilationConcept,
} from "./helpers/fixtures.ts";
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

async function openDinDialog(card: MeltemHouseControlCard): Promise<HTMLDialogElement> {
  requireButton(card, "button.hc-din-trigger").click();
  await card.updateComplete;
  return requireEl<HTMLDialogElement>(card, "dialog.hc-din-dialog");
}

describe("<meltem-house-control-card> DIN 1946-6 ventilation concept", () => {
  it("renders nothing when ventilation_concept is unconfigured (null)", async () => {
    const { hass } = makeSubHass(makeHousePayload({ ventilation_concept: null }));
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-house-kpis")).not.toBeNull();
    });
    expect(queryEl(card, "button.hc-din-trigger")).toBeNull();
    expect(queryEl(card, "dialog.hc-din-dialog")).toBeNull();
  });

  it("renders compact DIN trigger and modal dialog with 4-segment progress bar, target ratio, 4 stages, and Details trigger", async () => {
    const { hass } = makeSubHass(
      makeHousePayload({
        ventilation_concept: makeVentilationConcept(),
      }),
    );
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, "button.hc-din-trigger")).not.toBeNull();
    });

    const trigger = requireButton(card, "button.hc-din-trigger");
    expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.querySelectorAll("h1, h2, h3, h4, h5, h6")).toHaveLength(0);
    expect(trigger.querySelector(".hc-din-title-icon")?.getAttribute("icon")).toBe(
      "mdi:home-analytics",
    );
    expect(trigger.querySelector(".hc-din-title")?.textContent?.trim()).toBe(
      "DIN 1946-6 ventilation concept",
    );
    expect(trigger.querySelector(".hc-din-level-badge")?.textContent).toContain("Reduced");
    expect(trigger.querySelector(".hc-din-level-badge")?.classList.contains("is-info")).toBe(true);
    expect(trigger.querySelector(".hc-din-summary-cov")?.textContent).toBe("87% of nominal");
    expect(queryEl(card, ".hc-din-body")).toBeNull();

    const dialog = await openDinDialog(card);
    expect(dialog.open).toBe(true);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(dialog.getAttribute("aria-labelledby")).toBe("mv-house-din-dialog-title");
    expect(requireEl(card, "#mv-house-din-dialog-title").textContent?.trim()).toBe(
      "DIN 1946-6 ventilation concept",
    );

    // Body header shows current / nominal target ratio alongside the reached level badge, coverage, and Details button.
    expect(requireEl(card, ".hc-din-current-flow").textContent).toBe(
      "105\u00a0m³/h / nominal target 120\u00a0m³/h",
    );
    expect(requireEl(card, ".hc-din-progress-end .hc-din-summary-cov").textContent).toBe(
      "87% of nominal",
    );

    // 4-segment progress bar aligns 1:1 with FL | RL | NL | IL and exposes accessible progressbar semantics.
    const segTrack = requireEl(card, '.hc-din-seg-track[role="progressbar"]');
    expect(segTrack.getAttribute("aria-label")).toBe("DIN 1946-6 stage progress: Reduced");
    expect(segTrack.getAttribute("aria-valuemin")).toBe("0");
    expect(segTrack.getAttribute("aria-valuemax")).toBe("100");
    expect(segTrack.getAttribute("aria-valuenow")).toBe("65");
    const segs = queryAll(card, ".hc-din-seg");
    expect(segs.map((el) => el.getAttribute("data-stage"))).toEqual(["fl", "rl", "nl", "il"]);
    expect(
      segs.map((el) => el.querySelector<HTMLElement>(".hc-din-seg-fill")?.style.inlineSize),
    ).toEqual(["100%", "100%", "58%", "0%"]);
    expect(segs[0].querySelector(".hc-din-seg-fill")?.classList.contains("tone-info")).toBe(true);

    // 4-stage target grid cumulatively marks met FL (is-reached) + active RL (is-current + aria-current)
    // and shows concise stage explanations inline on every card.
    const stages = queryAll<HTMLButtonElement>(card, "button.hc-din-stage");
    expect(stages).toHaveLength(4);
    expect(stages.map((el) => el.getAttribute("data-stage"))).toEqual(["fl", "rl", "nl", "il"]);
    expect(stages[0].classList.contains("is-reached")).toBe(true);
    expect(stages[0].classList.contains("is-current")).toBe(false);
    expect(stages[0].classList.contains("tone-info")).toBe(true);
    expect(stages[0].querySelector(".hc-din-stage-check")?.getAttribute("icon")).toBe("mdi:check");
    expect(stages[0].querySelector(".hc-din-stage-desc")?.textContent).toContain(
      "Moisture protection",
    );
    expect(stages[1].classList.contains("is-current")).toBe(true);
    expect(stages[1].classList.contains("tone-info")).toBe(true);
    expect(stages[1].getAttribute("aria-current")).toBe("step");
    expect(stages[1].querySelector(".hc-din-stage-check")?.getAttribute("icon")).toBe(
      "mdi:check-circle",
    );
    expect(stages[2].classList.contains("is-reached")).toBe(false);
    expect(stages[2].classList.contains("is-current")).toBe(false);
    expect(stages[2].querySelector(".hc-din-stage-check")).toBeNull();
    expect(stages[3].querySelector(".hc-din-stage-desc")?.textContent).toContain("Peak demand");

    // Formula source metadata, disclaimer, and no area-range note.
    expect(requireEl(card, ".hc-din-source").textContent).toBe("DIN 1946-6 area formula (120 m²)");
    expect(queryEl(card, ".hc-din-area-note")).toBeNull();
    expect(requireEl(card, ".hc-din-disclaimer").textContent).toContain("Orientation only");
    expect(queryEl(card, ".hc-din-waiting")).toBeNull();
    expect(queryEl(card, ".hc-din-ach-block")).toBeNull();

    // Clicking the Details button closes the modal and dispatches hass-more-info.
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    const detailsBtn = requireButton(card, ".hc-din-details-btn");
    expect(detailsBtn.textContent).toContain("Details");
    expect(detailsBtn.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:open-in-new");
    detailsBtn.click();
    await card.updateComplete;
    expect(dialog.open).toBe(false);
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
      expect(queryEl(card, "button.hc-din-trigger")).not.toBeNull();
    });
    await openDinDialog(card);

    expect(requireEl(card, ".hc-din-summary-cov").textContent).toBe("111% of moisture protection");
    expect(requireEl(card, ".hc-din-current-flow").textContent).toBe("50\u00a0m³/h");
    const segTrack = requireEl(card, ".hc-din-seg-track");
    expect(segTrack.getAttribute("aria-valuenow")).toBe("100");
    expect(queryAll(card, ".hc-din-seg")).toHaveLength(1);
    expect(queryAll(card, ".hc-din-stage")).toHaveLength(1);
    expect(requireEl(card, '.hc-din-stage[data-stage="fl"]').classList.contains("is-current")).toBe(
      true,
    );
    expect(requireEl(card, ".hc-din-source").textContent).toBe("Custom planner values");
    expect(queryEl(card, ".hc-din-details-btn")).toBeNull();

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
      readonly badgeClass: string;
      readonly fillClass: string;
    }> = [
      { level: "below_moisture_protection", badgeClass: "is-warn", fillClass: "tone-warn" },
      { level: "moisture_protection", badgeClass: "tone-neutral", fillClass: "tone-neutral" },
      { level: "reduced", badgeClass: "is-info", fillClass: "tone-info" },
      { level: "nominal", badgeClass: "is-ok", fillClass: "tone-ok" },
      { level: "intensive", badgeClass: "is-ok", fillClass: "tone-ok" },
    ];

    const { hass, push } = makeSubHass(
      makeHousePayload({
        ventilation_concept: makeVentilationConcept({ level_reached: cases[0].level }),
      }),
    );
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, "button.hc-din-trigger")).not.toBeNull();
    });
    await openDinDialog(card);

    for (const tc of cases) {
      push(
        makeHousePayload({
          ventilation_concept: makeVentilationConcept({ level_reached: tc.level }),
        }),
      );
      await card.updateComplete;
      const badge = requireEl(card, ".hc-din-trigger .hc-din-level-badge");
      expect(badge.classList.contains(tc.badgeClass)).toBe(true);
      expect(requireEl(card, ".hc-din-seg-fill").classList.contains(tc.fillClass)).toBe(true);
    }
  });

  it("handles incomplete totals (null level/flow) and deduplicates sustained under-ventilation banner against top alert", async () => {
    const { hass, push } = makeSubHass(
      makeHousePayload({
        ventilation_concept: makeVentilationConcept({
          current_airflow_m3h: null,
          moisture_protection_coverage_pct: null,
          nominal_coverage_pct: null,
          level_reached: null,
        }),
      }),
    );
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, "button.hc-din-trigger")).not.toBeNull();
    });
    await openDinDialog(card);

    const badge = requireEl(card, ".hc-din-trigger .hc-din-level-badge");
    expect(badge.classList.contains("is-muted")).toBe(true);
    expect(badge.classList.contains("tone-neutral")).toBe(true);
    expect(badge.textContent).toContain("Waiting");
    expect(queryEl(card, ".hc-din-summary-cov")).toBeNull();
    expect(queryEl(card, ".hc-din-seg-track")).toBeNull();
    expect(requireEl(card, ".hc-din-waiting").textContent).toContain(
      "Waiting for complete airflow readings from all units.",
    );
    // Details button still allows inspecting the entity even while totals are pending.
    expect(requireButton(card, ".hc-din-details-btn").textContent).toContain("Details");

    // Sustained under-ventilation banner appears as full warning row when no top alert duplicates it.
    push(
      makeHousePayload({
        alerts: [],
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
    expect(queryEl(card, ".hc-din-under-vent-note")).toBeNull();

    // When top alerts already include din_under_ventilation, downgrade body note to compact muted line.
    push(
      makeHousePayload({
        alerts: [
          makeAlertItem({
            code: "din_under_ventilation",
            severity: "warning",
            title: "Below moisture protection",
            detail: "6.5 h",
          }),
        ],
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
    expect(queryEl(card, ".hc-din-body .mv-alert-row.sev-warning")).toBeNull();
    expect(requireEl(card, ".hc-din-under-vent-note").textContent).toContain(
      "Below moisture protection for 6.5 h",
    );
  });

  it("renders whole-house ACH summary, interactive/more-info/static room ACH chips, and German locale formatting", async () => {
    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    const { hass, push } = makeSubHass(
      makeHousePayload({
        ventilation_concept: makeVentilationConcept({
          area_outside_standard_range: true,
          below_moisture_protection_hours: 4.5,
          under_ventilation_hint: true,
          house_air_change_rate: 0.48,
          total_room_volume_m3: 280,
          current_airflow_m3h: 135,
        }),
        units: [
          makeHouseUnit({
            key: "slave_2",
            name: "Living",
            air_change_rate: 0.45,
            air_change_rate_entity_id: "sensor.living_ach",
          }),
          makeHouseUnit({ key: "slave_3", name: "Bedroom", air_change_rate: null }),
          makeHouseUnit({
            key: "slave_4",
            name: "Bath",
            air_change_rate: 1.2,
            air_change_rate_entity_id: null,
          }),
        ],
      }),
    );
    const card = mountHouse({ show_header: true, room_navigation_enabled: false }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, "button.hc-din-trigger")).not.toBeNull();
    });
    const dialog = await openDinDialog(card);

    // Whole-house ACH summary + tooltip renders alongside room ACH heading.
    expect(requireEl(card, ".hc-din-ach-heading").textContent).toBe("Room air change rates");
    expect(requireEl(card, ".hc-din-house-ach-text").textContent?.trim()).toBe(
      "Total: 0.48 h⁻¹ (280 m³ room vol.)",
    );
    const houseAchTip = requireEl<HTMLElement & { text: string }>(
      card,
      ".hc-din-house-ach mv-tooltip",
    );
    expect(houseAchTip.text).toContain("135 m³/h across 280 m³ configured room volume.");
    expect(houseAchTip.text).toContain("Living-room guide:");

    // Standalone card: unit with air_change_rate_entity_id closes dialog and opens More Info;
    // unit without renders static muted span with elevated band icon/class.
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    const achMoreInfoBtn = requireButton(card, ".hc-din-ach-chips button.hc-din-ach-chip");
    expect(achMoreInfoBtn.textContent).toContain("Living: 0.45\u00a0h⁻¹");
    expect(achMoreInfoBtn.classList.contains("ach-nominal")).toBe(true);
    expect(achMoreInfoBtn.querySelector("ha-icon")?.getAttribute("icon")).toBe(
      "mdi:check-circle-outline",
    );
    const staticChips = queryAll(card, ".hc-din-ach-chips span.hc-din-ach-chip.is-static");
    expect(staticChips).toHaveLength(1);
    expect(staticChips[0].textContent).toContain("Bath: 1.20\u00a0h⁻¹");
    expect(staticChips[0].classList.contains("ach-high")).toBe(true);
    expect(staticChips[0].querySelector("ha-icon")?.getAttribute("icon")).toBe(
      "mdi:arrow-up-circle-outline",
    );

    achMoreInfoBtn.click();
    await card.updateComplete;
    expect(dialog.open).toBe(false);
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.living_ach"]);

    // Enabling room navigation turns ACH chips into clickable navigation buttons that close the dialog.
    card.setConfig({ show_header: true, room_navigation_enabled: true });
    await card.updateComplete;
    await openDinDialog(card);
    const nav = captureEvents<{ replace: boolean }>(window, "location-changed");
    const navBtns = queryAll<HTMLButtonElement>(card, ".hc-din-ach-chips button.hc-din-ach-chip");
    expect(navBtns).toHaveLength(2);
    navBtns[0].click();
    await card.updateComplete;
    expect(dialog.open).toBe(false);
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
          house_air_change_rate: 0.48,
          total_room_volume_m3: 280,
          current_airflow_m3h: 135,
        }),
        units: [
          makeHouseUnit({ key: "slave_2", name: "Wohnzimmer", air_change_rate: 0.45 }),
          makeHouseUnit({ key: "slave_3", name: "Schlafzimmer", air_change_rate: null }),
        ],
      }),
    );
    await card.updateComplete;
    await openDinDialog(card);
    expect(requireEl(card, ".hc-din-title").textContent?.trim()).toBe("DIN 1946-6 Lüftungskonzept");
    expect(requireEl(card, ".hc-din-trigger .hc-din-level-badge").textContent).toContain(
      "Reduziert",
    );
    expect(requireEl(card, ".hc-din-summary-cov").textContent).toBe("87\u00a0% Nennlüftung");
    expect(requireEl(card, ".hc-din-current-flow").textContent).toBe(
      "135\u00a0m³/h / Ziel Nennlüftung 120\u00a0m³/h",
    );
    expect(requireEl(card, '.hc-din-stage[data-stage="fl"] .hc-din-stage-val').textContent).toBe(
      "36\u00a0m³/h",
    );
    expect(requireEl(card, ".hc-din-source").textContent).toBe(
      "DIN-1946-6-Flächenformel (120\u00a0m²)",
    );
    expect(requireEl(card, ".hc-din-area-note").textContent).toContain("30–210-m²-Formelbereichs");
    expect(requireEl(card, ".hc-din-body .mv-alert-row.sev-warning").textContent).toContain(
      "Seit 4,5\u00a0Std. unter Feuchteschutz",
    );
    expect(requireEl(card, ".hc-din-ach-heading").textContent).toBe("Luftwechselraten pro Raum");
    expect(requireEl(card, ".hc-din-house-ach-text").textContent?.trim()).toBe(
      "Gesamt: 0,48\u00a0h⁻¹ (280\u00a0m³ Raumvol.)",
    );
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
      expect(queryEl(card, "button.hc-din-trigger")).not.toBeNull();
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

  it("handles zero-stage planner concept, house ACH without volume tooltip, and room ACH without house ACH", async () => {
    const { hass, push } = makeSubHass(
      makeHousePayload({
        units: [makeHouseUnit({ key: "slave_2", name: "Living", air_change_rate: null })],
        ventilation_concept: makeVentilationConcept({
          source: "planner",
          living_area_m2: null,
          moisture_protection_m3h: null,
          reduced_m3h: null,
          nominal_m3h: null,
          intensive_m3h: null,
          current_airflow_m3h: null,
          moisture_protection_coverage_pct: null,
          nominal_coverage_pct: null,
          level_reached: null,
          entity_id: null,
          house_air_change_rate: 0.42,
          total_room_volume_m3: 280,
        }),
      }),
    );
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, "button.hc-din-trigger")).not.toBeNull();
    });
    await openDinDialog(card);

    expect(queryEl(card, ".hc-din-progress-block")).toBeNull();
    expect(queryEl(card, ".hc-din-stages")).toBeNull();
    expect(queryEl(card, ".hc-din-ach-chips")).toBeNull();
    expect(requireEl(card, ".hc-din-house-ach-text").textContent).toContain("0.42");
    expect(queryEl(card, ".hc-din-house-ach mv-tooltip")).toBeNull();

    // Room ACH present while house ACH is null, with non-navigable static chip (no entityId).
    push(
      makeHousePayload({
        units: [
          makeHouseUnit({
            key: "slave_2",
            name: "Living",
            air_change_rate: 0.5,
            air_change_rate_entity_id: null,
            navigation_path: undefined,
          }),
        ],
        ventilation_concept: makeVentilationConcept({
          house_air_change_rate: null,
          total_room_volume_m3: null,
        }),
      }),
    );
    await card.updateComplete;
    expect(queryEl(card, ".hc-din-house-ach")).toBeNull();
    expect(requireEl(card, ".hc-din-ach-chip.is-static").textContent).toContain("Living");
    // Standalone ACH guide tooltip appears next to heading when whole-house summary is absent.
    expect(
      requireEl<HTMLElement & { text: string }>(card, ".hc-din-ach-heading-wrap mv-tooltip").text,
    ).toContain("Living-room guide:");
  });

  it("opens inline confirmation on DIN stage click and applies balanced airflow with headroom", async () => {
    const units = Array.from({ length: 6 }, (_, i) =>
      makeHouseUnit({
        key: `slave_${i + 2}`,
        name: `Room ${i + 1}`,
        device_id: `dev_${i + 2}`,
        available: true,
        max_airflow: 100,
      }),
    );
    const { hass } = makeSubHass(
      makeHousePayload({
        configured_unit_count: 6,
        available_unit_count: 6,
        gateway_device_id: "gw_dev",
        max_common_airflow: 100,
        units,
        ventilation_concept: makeVentilationConcept({
          moisture_protection_m3h: 39.8,
          reduced_m3h: 93,
          nominal_m3h: 132.8,
          intensive_m3h: 172.6,
          current_airflow_m3h: 130,
          level_reached: "reduced",
        }),
      }),
    );
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, "button.hc-din-trigger")).not.toBeNull();
    });
    const dialog = await openDinDialog(card);

    // Click NL stage -> opens inline confirmation bar (24 m³/h per unit = 144 m³/h >= 132.8 m³/h).
    const nlBtn = requireButton(card, '.hc-din-stage[data-stage="nl"]');
    nlBtn.click();
    await card.updateComplete;

    expect(nlBtn.getAttribute("aria-expanded")).toBe("true");
    const confirmBar = requireEl(card, "#mv-house-din-confirm-bar");
    expect(confirmBar.textContent).toContain("Apply DIN stage Nominal");
    expect(confirmBar.textContent).toContain("24 m³/h");
    expect(confirmBar.textContent).toContain("144 m³/h");

    // Cancel closes confirmation bar without calling service.
    requireButton(card, "#mv-house-din-confirm-bar .mv-confirm-cancel").click();
    await card.updateComplete;
    expect(queryEl(card, "#mv-house-din-confirm-bar")).toBeNull();
    expect(hass.callService).not.toHaveBeenCalled();

    // Reopen NL and confirm -> closes modal and sends balanced set_airflow(24, 24) to gateway device.
    nlBtn.click();
    await card.updateComplete;
    requireButton(card, "#mv-house-din-confirm-bar .hc-din-confirm-apply").click();
    await vi.waitFor(() => {
      expect(hass.callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 24, extract_airflow: 24 },
        { device_id: "gw_dev" },
      );
    });
    expect(dialog.open).toBe(false);
    expect(queryEl(card, "#mv-house-din-confirm-bar")).toBeNull();
  });

  it("shows warning tone when DIN stage target exceeds capacity and disables stages offline", async () => {
    const { hass, push } = makeSubHass(
      makeHousePayload({
        configured_unit_count: 1,
        available_unit_count: 1,
        gateway_device_id: "gw_dev",
        max_common_airflow: 100,
        units: [
          makeHouseUnit({ key: "slave_2", name: "Living", device_id: "dev_2", available: true }),
        ],
        ventilation_concept: makeVentilationConcept({
          intensive_m3h: 150,
        }),
      }),
    );
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, "button.hc-din-trigger")).not.toBeNull();
    });
    await openDinDialog(card);

    const ilBtn = requireButton(card, '.hc-din-stage[data-stage="il"]');
    ilBtn.click();
    await card.updateComplete;
    const confirmBar = requireEl(card, "#mv-house-din-confirm-bar");
    expect(confirmBar.classList.contains("is-warn")).toBe(true);
    expect(confirmBar.textContent).toContain("max 100 m³/h");

    // Going offline closes the confirmation bar and disables all stage buttons while dialog stays inspectable.
    push(
      makeHousePayload({
        gateway_connected: false,
        configured_unit_count: 1,
        available_unit_count: 0,
        units: [
          makeHouseUnit({ key: "slave_2", name: "Living", device_id: "dev_2", available: false }),
        ],
        ventilation_concept: makeVentilationConcept({ intensive_m3h: 150 }),
      }),
    );
    await card.updateComplete;
    expect(queryEl(card, "#mv-house-din-confirm-bar")).toBeNull();
    expect(requireButton(card, '.hc-din-stage[data-stage="il"]').disabled).toBe(true);
  });

  it("handles modal close button, backdrop click, staged cancel event, and live payload reconciliation", async () => {
    const baseConcept = makeVentilationConcept();
    const { hass, push } = makeSubHass(makeHousePayload({ ventilation_concept: baseConcept }));
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, "button.hc-din-trigger")).not.toBeNull();
    });

    const dialog = await openDinDialog(card);
    expect(dialog.open).toBe(true);

    // 1) Each of the 4 stages (fl, rl, nl, il) reconciles to stay open when threshold remains positive.
    for (const stage of ["fl", "rl", "nl", "il"] as const) {
      requireButton(card, `.hc-din-stage[data-stage="${stage}"]`).click();
      await card.updateComplete;
      expect(queryEl(card, "#mv-house-din-confirm-bar")).not.toBeNull();

      push(makeHousePayload({ ventilation_concept: { ...baseConcept } }));
      await card.updateComplete;
      expect(queryEl(card, "#mv-house-din-confirm-bar")).not.toBeNull();
    }

    // 2) First cancel event while stage confirm is open cancels only the confirm bar (keeps dialog open).
    const cancelEv = new Event("cancel", { cancelable: true });
    dialog.dispatchEvent(cancelEv);
    await card.updateComplete;
    expect(cancelEv.defaultPrevented).toBe(true);
    expect(queryEl(card, "#mv-house-din-confirm-bar")).toBeNull();
    expect(dialog.open).toBe(true);

    // 3) Clicking close button closes the dialog; clicking backdrop also closes it.
    requireButton(card, "button.hc-din-dialog-close").click();
    await card.updateComplete;
    expect(dialog.open).toBe(false);

    await openDinDialog(card);
    // Clicking inside dialog surface keeps dialog open; clicking backdrop closes it.
    requireEl(card, ".hc-din-dialog-surface").click();
    await card.updateComplete;
    expect(dialog.open).toBe(true);

    dialog.click();
    await card.updateComplete;
    expect(dialog.open).toBe(false);

    // 4) Reconcile closes open DIN confirm when threshold drops to 0 and closes modal when concept disappears.
    await openDinDialog(card);
    requireButton(card, '.hc-din-stage[data-stage="fl"]').click();
    await card.updateComplete;
    expect(queryEl(card, "#mv-house-din-confirm-bar")).not.toBeNull();
    push(
      makeHousePayload({
        ventilation_concept: { ...baseConcept, moisture_protection_m3h: 0 },
      }),
    );
    await card.updateComplete;
    expect(queryEl(card, "#mv-house-din-confirm-bar")).toBeNull();

    push(makeHousePayload({ ventilation_concept: baseConcept }));
    await card.updateComplete;
    requireButton(card, '.hc-din-stage[data-stage="nl"]').click();
    await card.updateComplete;
    expect(queryEl(card, "#mv-house-din-confirm-bar")).not.toBeNull();
    push(makeHousePayload({ ventilation_concept: null }));
    await card.updateComplete;
    expect(queryEl(card, "dialog.hc-din-dialog")).toBeNull();
  });

  it("renders calm neutral Ventilation off badge on intentional All Off (< 6h) and amber warning for sustained off (>= 6h) or low active flow", async () => {
    const offUnits = [
      makeHouseUnit({
        key: "slave_2",
        name: "Living",
        operation_mode: "off",
        supply_air_flow: 0,
        extract_air_flow: 0,
      }),
      makeHouseUnit({
        key: "slave_3",
        name: "Bath",
        operation_mode: "off",
        supply_air_flow: 0,
        extract_air_flow: 0,
      }),
    ];
    const lowFlowUnits = [
      makeHouseUnit({
        key: "slave_2",
        name: "Living",
        operation_mode: "manual",
        supply_air_flow: 10,
        extract_air_flow: 10,
      }),
      makeHouseUnit({
        key: "slave_3",
        name: "Bath",
        operation_mode: "manual",
        supply_air_flow: 10,
        extract_air_flow: 10,
      }),
    ];

    // 1. Intentional All Off (< 6h, under_ventilation_hint=false): neutral muted badge on both trigger and dialog.
    const { hass, push } = makeSubHass(
      makeHousePayload({
        configured_unit_count: 2,
        available_unit_count: 2,
        total_supply_air_flow: 0,
        total_extract_air_flow: 0,
        total_airflow_balance: 0,
        units: offUnits,
        ventilation_concept: makeVentilationConcept({
          level_reached: "below_moisture_protection",
          current_airflow_m3h: 0,
          nominal_coverage_pct: 0,
          moisture_protection_coverage_pct: 0,
          under_ventilation_hint: false,
          below_moisture_protection_hours: 1.5,
        }),
      }),
    );
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, "button.hc-din-trigger")).not.toBeNull();
    });
    await openDinDialog(card);

    for (const sel of [
      ".hc-din-trigger .hc-din-level-badge",
      ".hc-din-dialog .hc-din-level-badge",
    ]) {
      const badge = requireEl(card, sel);
      expect(badge.classList.contains("is-muted")).toBe(true);
      expect(badge.classList.contains("tone-neutral")).toBe(true);
      expect(badge.classList.contains("is-warn")).toBe(false);
      expect(badge.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:fan-off");
      expect(badge.textContent).toContain("Ventilation off");
    }

    // German localization for intentional All Off.
    card.setConfig({ show_header: true, language: "de" });
    await card.updateComplete;
    expect(requireEl(card, ".hc-din-trigger .hc-din-level-badge").textContent).toContain(
      "Lüftung aus",
    );
    expect(requireEl(card, ".hc-din-dialog .hc-din-level-badge").textContent).toContain(
      "Lüftung aus",
    );

    // 2. All Off >= 6h (under_ventilation_hint=true): amber warning restores automatically.
    card.setConfig({ show_header: true, language: "en" });
    push(
      makeHousePayload({
        configured_unit_count: 2,
        available_unit_count: 2,
        total_supply_air_flow: 0,
        total_extract_air_flow: 0,
        total_airflow_balance: 0,
        units: offUnits,
        ventilation_concept: makeVentilationConcept({
          level_reached: "below_moisture_protection",
          current_airflow_m3h: 0,
          nominal_coverage_pct: 0,
          moisture_protection_coverage_pct: 0,
          under_ventilation_hint: true,
          below_moisture_protection_hours: 6.5,
        }),
      }),
    );
    await card.updateComplete;
    for (const sel of [
      ".hc-din-trigger .hc-din-level-badge",
      ".hc-din-dialog .hc-din-level-badge",
    ]) {
      const badge = requireEl(card, sel);
      expect(badge.classList.contains("is-warn")).toBe(true);
      expect(badge.classList.contains("is-muted")).toBe(false);
      expect(badge.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:water-alert-outline");
      expect(badge.textContent).toContain("Below moisture protection");
    }

    // 3. Running below FL (0 < flow < FL, units active): keeps amber warning even when hint is false.
    push(
      makeHousePayload({
        configured_unit_count: 2,
        available_unit_count: 2,
        total_supply_air_flow: 20,
        total_extract_air_flow: 20,
        total_airflow_balance: 0,
        units: lowFlowUnits,
        ventilation_concept: makeVentilationConcept({
          level_reached: "below_moisture_protection",
          current_airflow_m3h: 20,
          nominal_coverage_pct: 16.6,
          moisture_protection_coverage_pct: 55.4,
          under_ventilation_hint: false,
          below_moisture_protection_hours: 0.5,
        }),
      }),
    );
    await card.updateComplete;
    for (const sel of [
      ".hc-din-trigger .hc-din-level-badge",
      ".hc-din-dialog .hc-din-level-badge",
    ]) {
      const badge = requireEl(card, sel);
      expect(badge.classList.contains("is-warn")).toBe(true);
      expect(badge.classList.contains("is-muted")).toBe(false);
      expect(badge.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:water-alert-outline");
      expect(badge.textContent).toContain("Below moisture protection");
    }
  });
});
