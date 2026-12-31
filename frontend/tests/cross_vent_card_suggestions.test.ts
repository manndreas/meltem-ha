import { describe, expect, it, vi } from "vitest";

import { MeltemCrossVentilationCard } from "../src/cards/cross_vent/cross-vent-card.ts";
import {
  type CrossVentLocalFavorite,
  loadLocalFavorites,
  localFavoritesStorageKey,
  MAX_LOCAL_FAVORITES,
  saveLocalFavorites,
} from "../src/cards/cross_vent/cross-vent-logic.ts";
import { CROSS_VENT_CARD_I18N } from "../src/generated/i18n/cross_vent.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  clickButton,
  mountSubCrossVentCard,
  queryRequired,
  setUnitRole,
} from "./helpers/cross_vent.ts";
import {
  makeCrossVentPayload as makePayload,
  makeCrossVentUnit as makeUnit,
} from "./helpers/fixtures.ts";
import { captureEvents } from "./helpers/hass.ts";

defineElementOnce("mv-test-cross-vent-card", MeltemCrossVentilationCard);

async function typeSaveName(
  card: MeltemCrossVentilationCard,
  value: string,
): Promise<HTMLInputElement> {
  const input = queryRequired<HTMLInputElement>(card, ".mv-cv-save-input");
  input.value = value;
  input.dispatchEvent(new InputEvent("input", { bubbles: true }));
  await card.updateComplete;
  return input;
}

async function saveFavoriteViaUi(card: MeltemCrossVentilationCard, name: string): Promise<void> {
  clickButton(card, ".mv-cv-save-trigger");
  await card.updateComplete;
  await typeSaveName(card, name);
  clickButton(card, ".mv-cv-save-confirm");
  await card.updateComplete;
}

async function deleteFavoriteViaUi(card: MeltemCrossVentilationCard): Promise<void> {
  clickButton(card, ".mv-cv-fav-delete");
  await card.updateComplete;
  clickButton(card, ".mv-cv-fav-delete-confirm");
  await card.updateComplete;
}

describe("MeltemCrossVentilationCard suggestions & local favorites", () => {
  it("renders draft-only smart suggestions without issuing service calls and clamps overloaded airflow", async () => {
    const summerAqPayload = makePayload({
      entry_id: "house_suggest",
      outdoor_air_temperature: 17.2,
      units: [
        makeUnit({
          key: "slave_2",
          name: "Living Room",
          max_airflow: 100,
          extract_air_temperature: 25.4,
          humidity_extract_air: 48,
          co2_extract_air: 650,
        }),
        makeUnit({
          key: "slave_3",
          name: "Bedroom",
          max_airflow: 97,
          extract_air_temperature: 22.6,
          humidity_extract_air: 50,
          co2_extract_air: 1140,
        }),
        makeUnit({
          key: "slave_4",
          name: "Bath",
          max_airflow: 97,
          extract_air_temperature: 22.8,
          humidity_extract_air: 71,
          co2_extract_air: 620,
        }),
        makeUnit({
          key: "slave_5",
          name: "Cellar",
          max_airflow: 97,
          frost_protection_active: true,
          extract_air_temperature: 26.5,
          co2_extract_air: 1400,
        }),
      ],
    });
    const { card, callService } = await mountSubCrossVentCard(
      summerAqPayload,
      { show_header: true, default_airflow: 70 },
      {},
      ".mv-cv-suggestion-btn",
    );
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-suggestion-btn")).toHaveLength(2);

    // Clicking summer cooling fills draft roles, clamps 70 -> 50 m³/h, leaves frost unit neutral, sends 0 commands.
    const coolingBtn = queryRequired<HTMLButtonElement>(
      card,
      '[data-suggestion-kind="summer_cooling"]',
    );
    expect(coolingBtn.textContent).toContain("Cool warmest rooms");
    expect(coolingBtn.textContent).toContain("25.4\u00a0°C (outdoor 17.2\u00a0°C)");
    coolingBtn.click();
    await card.updateComplete;

    expect(callService).not.toHaveBeenCalled();
    expect(coolingBtn.getAttribute("aria-pressed")).toBe("true");
    expect(
      queryRequired(card, '[data-unit-key="slave_2"] .role-extract').getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      queryRequired(card, '[data-unit-key="slave_3"] .role-supply').getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      queryRequired(card, '[data-unit-key="slave_5"] .role-neutral').getAttribute("aria-pressed"),
    ).toBe("true");
    // 2 supply (97, 97) vs 1 extract (100) -> maxFeasibleAirflow is 50; initial 70 clamps to 50.
    expect(queryRequired(card, ".mv-cv-slider-val").textContent).toContain("50\u00a0m³/h");

    // Air quality suggestion also fills draft only and sends 0 commands.
    const aqBtn = queryRequired<HTMLButtonElement>(card, '[data-suggestion-kind="air_quality"]');
    expect(aqBtn.textContent).toContain("1140 ppm");
    expect(aqBtn.textContent).toContain("71%");
    aqBtn.click();
    await card.updateComplete;
    expect(callService).not.toHaveBeenCalled();
    expect(aqBtn.getAttribute("aria-pressed")).toBe("true");
  });

  it("supports saving, applying, persisting, entry-isolating, deleting, capping, and storage-error toasting for local favorites", async () => {
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const alphaPayload = makePayload({ entry_id: "house_alpha" });
    const { card, push, callService } = await mountSubCrossVentCard(alphaPayload, {
      show_header: true,
      default_airflow: 50,
      presets: [
        {
          name: "YAML Night",
          supply_units: ["slave_2"],
          extract_units: ["slave_4"],
          airflow: 35,
          balance_airflow: true,
        },
      ],
    });

    await setUnitRole(card, "slave_2", "supply");
    await setUnitRole(card, "slave_3", "extract");
    await setUnitRole(card, "slave_4", "extract");

    // Open Save favorite inline bar, verify default name, Escape cancel, reopen, save with Enter.
    const saveTrigger = clickButton(card, ".mv-cv-save-trigger");
    await card.updateComplete;
    const saveBar = queryRequired(card, ".mv-cv-save-bar");
    expect(queryRequired<HTMLInputElement>(card, ".mv-cv-save-input").value).toBe(
      "Living Room → Bedroom +1",
    );

    saveBar.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).toBeNull();

    saveTrigger.click();
    await card.updateComplete;
    const saveInput = await typeSaveName(card, "Evening purge");
    saveInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await card.updateComplete;

    expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).toBeNull();
    expect(queryRequired(card, ".mv-cv-presets .mv-cv-section-label").textContent).toBe(
      "Presets & favorites",
    );
    expect(queryRequired(card, ".mv-cv-presets .mv-cv-fav-local-note").textContent).toContain(
      "Saved in this browser",
    );
    // YAML preset stays read-only first; local favorite pill appears right after with sibling apply + delete buttons.
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-preset-btn")).toHaveLength(1);
    const favPills = card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill");
    expect(favPills).toHaveLength(1);
    expect(favPills?.[0]?.querySelector(".mv-cv-fav-apply")?.textContent).toContain(
      "Evening purge",
    );
    expect(favPills?.[0]?.querySelector(".mv-cv-fav-apply")?.getAttribute("aria-pressed")).toBe(
      "true",
    );

    // Saving again with the same name overwrites in-place instead of spawning "(2)".
    await saveFavoriteViaUi(card, "Evening purge");
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(1);
    expect(loadLocalFavorites("house_alpha").map((f) => f.name)).toEqual(["Evening purge"]);

    // Mount a second card with same entry_id (and NO YAML presets) -> loads persisted favorite from localStorage.
    const { card: card2 } = await mountSubCrossVentCard(alphaPayload, {}, {}, ".mv-cv-fav-pill");
    expect(card2.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(1);
    expect(queryRequired(card2, ".mv-cv-presets .mv-cv-section-label").textContent).toBe(
      "Saved favorites",
    );

    // Apply persisted favorite on card2 -> sets exact roles & airflow.
    clickButton(card2, ".mv-cv-fav-apply");
    await card2.updateComplete;
    expect(
      queryRequired(card2, '[data-unit-key="slave_2"] .role-supply').getAttribute("aria-pressed"),
    ).toBe("true");
    expect(queryRequired(card2, ".mv-cv-slider-val").textContent).toContain("50\u00a0m³/h");

    // Different entry_id sees isolated (empty) favorites AND clears any visible action error.
    callService.mockRejectedValueOnce(new Error("Entry A failure"));
    clickButton(card, ".mv-cv-start-btn");
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Entry A failure",
      );
    });
    push({ ...alphaPayload, entry_id: "house_beta" });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(0);
    expect(card.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
    push(alphaPayload);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(1);

    // Delete favorite requires 2-step inline confirmation (Cancel & document Escape keep it; Confirm removes it).
    clickButton(card, ".mv-cv-fav-delete");
    await card.updateComplete;
    const confirmBar = queryRequired(card, ".mv-cv-fav-confirm");
    expect(confirmBar.textContent).toContain("Delete favorite “Evening purge”?");
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(1);
    clickButton(card, ".mv-cv-fav-delete-cancel");
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-fav-confirm")).toBeNull();
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(1);

    clickButton(card, ".mv-cv-fav-delete");
    await card.updateComplete;
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-fav-confirm")).toBeNull();

    // Outside pointerdown dismisses favorite delete confirm popout cleanly.
    clickButton(card, ".mv-cv-fav-delete");
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-fav-confirm")).not.toBeNull();
    const outsidePtr = new Event("pointerdown", { bubbles: true, composed: true });
    document.body.dispatchEvent(outsidePtr);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-fav-confirm")).toBeNull();

    await deleteFavoriteViaUi(card);
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(0);
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-preset-btn")).toHaveLength(1);
    expect(loadLocalFavorites("house_alpha")).toEqual([]);

    // Fill up to MAX_LOCAL_FAVORITES (5) -> displays max limit label instead of save button.
    for (let i = 1; i <= MAX_LOCAL_FAVORITES; i += 1) {
      await saveFavoriteViaUi(card, `Scene ${i}`);
    }
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(MAX_LOCAL_FAVORITES);
    expect(card.shadowRoot?.querySelector(".mv-cv-save-trigger")).toBeNull();
    expect(queryRequired(card, ".mv-cv-save-limit").textContent).toContain("Max 5");

    // Storage write error on delete shows honest error toast and preserves existing list.
    toasts.clear();
    vi.spyOn(window.localStorage, "setItem").mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    await deleteFavoriteViaUi(card);
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(MAX_LOCAL_FAVORITES);
    expect(toasts.events.map((e) => e.message)).toContain(
      CROSS_VENT_CARD_I18N.en.toast_favorite_storage_error,
    );

    // Delete one, then simulate storage write error on save -> shows error toast and keeps count unchanged.
    await deleteFavoriteViaUi(card);
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(
      MAX_LOCAL_FAVORITES - 1,
    );
    toasts.clear();
    vi.spyOn(window.localStorage, "setItem").mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    clickButton(card, ".mv-cv-save-trigger");
    await card.updateComplete;
    clickButton(card, ".mv-cv-save-confirm");
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(
      MAX_LOCAL_FAVORITES - 1,
    );
    expect(toasts.events.map((e) => e.message)).toContain(
      CROSS_VENT_CARD_I18N.en.toast_favorite_storage_error,
    );
  });

  it("handles live suggestion highlight, cross-tab storage sync, missing-unit warning, and disconnect cleanup", async () => {
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const payload = makePayload({
      entry_id: "sync_house",
      outdoor_air_temperature: 17.0,
      units: [
        makeUnit({
          key: "slave_2",
          name: "Living",
          extract_air_temperature: 26.0,
          co2_extract_air: 550,
          humidity_extract_air: 45,
        }),
        makeUnit({
          key: "slave_3",
          name: "Bedroom",
          extract_air_temperature: 22.0,
          co2_extract_air: 550,
          humidity_extract_air: 45,
        }),
        makeUnit({
          key: "slave_4",
          name: "Bath",
          extract_air_temperature: 23.0,
          co2_extract_air: 550,
          humidity_extract_air: 45,
        }),
      ],
    });
    const { card, push } = await mountSubCrossVentCard(
      payload,
      { show_header: true, default_airflow: 40 },
      {},
      '[data-suggestion-kind="summer_cooling"]',
    );

    // Click summer cooling suggestion -> highlighted; telemetry shift flips rooms -> highlight clears automatically!
    const coolingBtn = clickButton(card, '[data-suggestion-kind="summer_cooling"]');
    await card.updateComplete;
    expect(coolingBtn.getAttribute("aria-pressed")).toBe("true");

    push({
      ...payload,
      units: [
        makeUnit({
          key: "slave_2",
          name: "Living",
          extract_air_temperature: 22.0,
          co2_extract_air: 550,
          humidity_extract_air: 45,
        }),
        makeUnit({
          key: "slave_3",
          name: "Bedroom",
          extract_air_temperature: 26.5,
          co2_extract_air: 550,
          humidity_extract_air: 45,
        }),
        makeUnit({
          key: "slave_4",
          name: "Bath",
          extract_air_temperature: 23.0,
          co2_extract_air: 550,
          humidity_extract_air: 45,
        }),
      ],
    });
    await card.updateComplete;
    expect(
      queryRequired(card, '[data-suggestion-kind="summer_cooling"]').getAttribute("aria-pressed"),
    ).toBe("false");

    // Re-click suggestion, then setConfig changing default_airflow clears active suggestion highlight.
    clickButton(card, '[data-suggestion-kind="summer_cooling"]');
    await card.updateComplete;
    expect(
      queryRequired(card, '[data-suggestion-kind="summer_cooling"]').getAttribute("aria-pressed"),
    ).toBe("true");
    card.setConfig({ show_header: true, default_airflow: 50 });
    await card.updateComplete;
    expect(
      queryRequired(card, '[data-suggestion-kind="summer_cooling"]').getAttribute("aria-pressed"),
    ).toBe("false");

    // Another tab writes a favorite directly to localStorage; storage event syncs it without reload.
    const otherTabFav: CrossVentLocalFavorite = {
      id: "fav_other_tab",
      name: "Other tab scene",
      supply_units: ["slave_2", "slave_removed"],
      extract_units: ["slave_3"],
      airflow: 35,
      balance_airflow: true,
    };
    saveLocalFavorites("sync_house", [otherTabFav]);
    window.dispatchEvent(
      new StorageEvent("storage", { key: localFavoritesStorageKey("sync_house") }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(1);

    // Applying favorite with removed unit key surfaces warning toast and marks favorite active.
    toasts.clear();
    clickButton(card, ".mv-cv-fav-apply");
    await card.updateComplete;
    expect(queryRequired(card, ".mv-cv-fav-apply").getAttribute("aria-pressed")).toBe("true");
    expect(
      toasts.events.some((e) => e.message.includes("Other tab scene") && e.message.includes("1")),
    ).toBe(true);

    // Read-before-write: another tab appends a 2nd favorite silently before this tab saves -> both preserved!
    const silentTabFav: CrossVentLocalFavorite = {
      id: "fav_silent",
      name: "Silent tab",
      supply_units: ["slave_2"],
      extract_units: ["slave_4"],
      airflow: 45,
      balance_airflow: true,
    };
    saveLocalFavorites("sync_house", [otherTabFav, silentTabFav]);
    await saveFavoriteViaUi(card, "My tab");
    expect(loadLocalFavorites("sync_house").map((f) => f.name)).toEqual([
      "Other tab scene",
      "Silent tab",
      "My tab",
    ]);

    // Another tab removes the currently active favorite -> card clears stale active selection cleanly.
    saveLocalFavorites("sync_house", [otherTabFav]);
    window.dispatchEvent(
      new StorageEvent("storage", { key: localFavoritesStorageKey("sync_house") }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(1);
    expect(queryRequired(card, ".mv-cv-fav-apply").getAttribute("aria-pressed")).toBe("false");

    // Disconnect resets open save bar cleanly.
    clickButton(card, ".mv-cv-save-trigger");
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).not.toBeNull();
    card.remove();
    document.body.appendChild(card);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).toBeNull();
  });

  it("couples preview arrow with extract group, mounts persistent error live region, and restores focus across save/delete/error flows", async () => {
    const { card } = await mountSubCrossVentCard(
      makePayload({ entry_id: "focus_house" }),
      { show_header: true },
      {
        callService: () => {
          throw new Error("Command failed");
        },
      },
    );

    // Persistent error alert live region is mounted with .is-empty initially.
    const errorLive = queryRequired(card, '.mv-cv-live-region[role="alert"]');
    expect(errorLive.classList.contains("is-empty")).toBe(true);

    // Assign supply + extract -> architectural stage & aligned supply/extract chip groups mount.
    await setUnitRole(card, "slave_2", "supply");
    await setUnitRole(card, "slave_3", "extract");

    const stage = queryRequired(card, ".mv-cv-stage");
    expect(stage.querySelector(".mv-hf-svg")).not.toBeNull();
    const chipsGrid = queryRequired(card, ".mv-cv-preview-chips");
    expect(
      chipsGrid.querySelector('.mv-cv-flow-group.is-supply[aria-label="Supply"]'),
    ).not.toBeNull();
    expect(
      chipsGrid.querySelector('.mv-cv-flow-group.is-extract[aria-label="Extract"]'),
    ).not.toBeNull();

    // Cancel Save favorite -> focus returns to .mv-cv-save-trigger.
    clickButton(card, ".mv-cv-save-trigger");
    await card.updateComplete;
    clickButton(card, ".mv-cv-save-cancel");
    await vi.waitFor(() => {
      expect(card.shadowRoot?.activeElement?.classList.contains("mv-cv-save-trigger")).toBe(true);
    });

    // Confirm two favorites -> focus returns cleanly after save.
    for (const name of ["Fav One", "Fav Two"]) {
      await saveFavoriteViaUi(card, name);
      await vi.waitFor(() => {
        expect(card.shadowRoot?.activeElement?.classList.contains("mv-cv-save-trigger")).toBe(true);
      });
    }

    // Confirm delete of first favorite -> focus moves to remaining adjacent favorite button.
    await deleteFavoriteViaUi(card);
    await vi.waitFor(() => {
      const active = card.shadowRoot?.activeElement;
      expect(active?.classList.contains("mv-cv-fav-apply")).toBe(true);
      expect(active?.textContent).toContain("Fav Two");
    });

    // Confirm delete of last favorite -> focus falls back to .mv-cv-save-trigger.
    await deleteFavoriteViaUi(card);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.activeElement?.classList.contains("mv-cv-save-trigger")).toBe(true);
    });

    // Trigger action error, then close -> persistent region returns to .is-empty and focus returns to Start button.
    clickButton(card, ".mv-cv-start-btn");
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });
    expect(errorLive.classList.contains("is-empty")).toBe(false);
    clickButton(card, ".mv-error-box .mv-retry-btn");
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
      expect(errorLive.classList.contains("is-empty")).toBe(true);
      const startBtn = queryRequired<HTMLButtonElement>(card, ".mv-cv-start-btn");
      expect(card.shadowRoot?.activeElement).toBe(startBtn);
      expect(startBtn.disabled).toBe(false);
    });
  });

  it("renders CO₂-only and RH-only air-quality suggestions and pluralizes missing-unit warnings", async () => {
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { card, push } = await mountSubCrossVentCard(
      makePayload({
        entry_id: "aq_plural_house",
        outdoor_air_temperature: 5.0,
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living Room",
            extract_air_temperature: 25.0,
            humidity_extract_air: 45,
            co2_extract_air: 1150,
          }),
          makeUnit({
            key: "slave_3",
            name: "Bedroom",
            extract_air_temperature: 22.0,
            humidity_extract_air: 48,
            co2_extract_air: 550,
          }),
        ],
      }),
      { show_header: true },
      {},
      '[data-suggestion-kind="air_quality"]',
    );

    // CO₂-only air-quality suggestion (winter outdoor temp disables summer cooling).
    const co2OnlyBtn = queryRequired<HTMLButtonElement>(
      card,
      '[data-suggestion-kind="air_quality"]',
    );
    expect(co2OnlyBtn.textContent).toContain("1150 ppm");
    expect(co2OnlyBtn.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:molecule-co2");

    // Humidity-only air-quality suggestion renders water-percent icon and RH%.
    push(
      makePayload({
        entry_id: "aq_plural_house",
        outdoor_air_temperature: 5.0,
        units: [
          makeUnit({
            key: "slave_2",
            name: "Bath",
            profile: "s_f",
            extract_air_temperature: 22.0,
            humidity_extract_air: 72,
          }),
          makeUnit({
            key: "slave_3",
            name: "Hall",
            profile: "s_f",
            extract_air_temperature: 21.0,
            humidity_extract_air: 45,
          }),
        ],
      }),
    );
    await card.updateComplete;
    const rhOnlyBtn = queryRequired<HTMLButtonElement>(
      card,
      '[data-suggestion-kind="air_quality"]',
    );
    expect(rhOnlyBtn.textContent).toContain("72%");
    expect(rhOnlyBtn.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:water-percent");

    // Plural missing-unit warning toast when favorite references >= 2 missing units.
    saveLocalFavorites("aq_plural_house", [
      {
        id: "fav_plural_missing",
        name: "Old house",
        supply_units: ["ghost_a"],
        extract_units: ["ghost_b"],
        airflow: 35,
        balance_airflow: true,
      },
    ]);
    window.dispatchEvent(
      new StorageEvent("storage", { key: localFavoritesStorageKey("aq_plural_house") }),
    );
    await card.updateComplete;
    toasts.clear();
    clickButton(card, ".mv-cv-fav-apply");
    await card.updateComplete;
    expect(
      toasts.events.some(
        (e) => e.message.includes("Old house") && e.message.includes("2 saved units"),
      ),
    ).toBe(true);
    // Applying favorite with airflow 100 on an all-M-WRG-S (97 max) house clamps airflow cleanly to 97,
    // and German delete confirmation renders localized "Löschen" button.
    saveLocalFavorites("aq_plural_house", [
      {
        id: "fav_high_flow",
        name: "Max flow",
        supply_units: ["slave_2"],
        extract_units: ["slave_3"],
        airflow: 100,
        balance_airflow: true,
      },
    ]);
    card.setConfig({ show_header: true, language: "de" });
    push(
      makePayload({
        entry_id: "aq_plural_house",
        language: "de",
        units: [
          makeUnit({ key: "slave_2", name: "Bad", profile: "s_f", max_airflow: 97 }),
          makeUnit({ key: "slave_3", name: "Flur", profile: "s_plain", max_airflow: 97 }),
        ],
      }),
    );
    window.dispatchEvent(
      new StorageEvent("storage", { key: localFavoritesStorageKey("aq_plural_house") }),
    );
    await card.updateComplete;
    clickButton(card, ".mv-cv-fav-apply");
    await card.updateComplete;
    expect(queryRequired(card, ".mv-cv-slider-val").textContent).toContain("97\u00a0m³/h");

    clickButton(card, ".mv-cv-fav-delete");
    await card.updateComplete;
    const deConfirmBar = queryRequired(card, ".mv-cv-fav-confirm");
    expect(deConfirmBar.textContent).toContain("Favorit „Max flow“ löschen?");
    expect(queryRequired(card, ".mv-cv-fav-delete-confirm").textContent).toContain("Löschen");
    deConfirmBar.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-fav-confirm")).toBeNull();
  });
});
