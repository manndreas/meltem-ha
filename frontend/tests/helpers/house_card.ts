import type { MeltemHouseControlCard } from "../../src/cards/house/house-card.ts";
import {
  type HouseCardConfig,
  type HouseCrossVentFavorite,
  houseCrossVentFavoritesStorageKey,
} from "../../src/cards/house/house-logic.ts";
import type {
  HomeAssistant,
  HouseOverviewPayload,
  HouseUnitSummaryPayload,
} from "../../src/types.ts";
import {
  makeActiveCrossVentilation,
  makeAlertItem,
  makeHousePayload,
  makeHouseUnit,
} from "./fixtures.ts";
import { type MountedCardWithHass, mountCard } from "./hass.ts";

export const CARD_TAG = "mv-test-house-card";

export const WS_HOUSE_TYPE = "meltem_ventilation/house_overview";

export function mountHouse(
  config: HouseCardConfig | undefined,
  hass: HomeAssistant,
): MountedCardWithHass<MeltemHouseControlCard>;
export function mountHouse(
  config?: HouseCardConfig,
  hass?: HomeAssistant | null,
): MeltemHouseControlCard;
export function mountHouse(
  config?: HouseCardConfig,
  hass?: HomeAssistant | null,
): MeltemHouseControlCard {
  return mountCard<MeltemHouseControlCard>(CARD_TAG, config, hass);
}

export function queryEl<T extends Element = HTMLElement>(
  card: MeltemHouseControlCard,
  selector: string,
): T | null {
  return card.shadowRoot?.querySelector<T>(selector) ?? null;
}

export function requireEl<T extends Element = HTMLElement>(
  card: MeltemHouseControlCard,
  selector: string,
): T {
  const el = queryEl<T>(card, selector);
  if (!el) {
    throw new Error(`Expected element matching "${selector}" in house card shadowRoot`);
  }
  return el;
}

export function queryAll<T extends Element = HTMLElement>(
  card: MeltemHouseControlCard,
  selector: string,
): T[] {
  return Array.from(card.shadowRoot?.querySelectorAll<T>(selector) ?? []);
}

export function requireButton(card: MeltemHouseControlCard, selector: string): HTMLButtonElement {
  return requireEl<HTMLButtonElement>(card, selector);
}

export function requireButtonByText(
  card: MeltemHouseControlCard,
  selector: string,
  text: string,
): HTMLButtonElement {
  const match = queryAll<HTMLButtonElement>(card, selector).find((btn) =>
    btn.textContent?.includes(text),
  );
  if (!match) {
    throw new Error(`Expected button matching "${selector}" containing "${text}"`);
  }
  return match;
}

export async function openPresetMenu(card: MeltemHouseControlCard): Promise<void> {
  const trigger = requireButton(card, ".mv-preset-menu-trigger");
  if (trigger.getAttribute("aria-expanded") !== "true") {
    trigger.click();
    await card.updateComplete;
  }
}

export async function clickPresetMenuOption(
  card: MeltemHouseControlCard,
  label: string,
): Promise<void> {
  await openPresetMenu(card);
  requireButtonByText(card, '[data-menu="preset"] .mv-menu-item', label).click();
  await card.updateComplete;
}

export function seedCrossVentFavorites(
  entryId: string | null | undefined,
  favorites: readonly HouseCrossVentFavorite[],
): string {
  const key = houseCrossVentFavoritesStorageKey(entryId);
  window.localStorage.setItem(key, JSON.stringify(favorites));
  return key;
}

export function makeHouseWithUnits(
  units: readonly HouseUnitSummaryPayload[],
  overrides: Partial<HouseOverviewPayload> = {},
): HouseOverviewPayload {
  return makeHousePayload({
    configured_unit_count: units.length,
    available_unit_count: units.filter((u) => u.available).length,
    units: [...units],
    ...overrides,
  });
}

export function makeRichHousePayload(
  overrides: Partial<HouseOverviewPayload> = {},
): HouseOverviewPayload {
  return makeHousePayload({
    total_supply_air_flow: 120,
    total_extract_air_flow: 90,
    total_airflow_balance: 30,
    heat_recovery_power_w: 380,
    heat_recovery_energy_kwh: 14.2,
    heat_loss_power_w: 55,
    heat_loss_energy_kwh: 2.1,
    active_cross_ventilation: makeActiveCrossVentilation({
      active: true,
      supply_units: ["Living", "Bedroom"],
      extract_units: ["Bath"],
      supply_flow: 60,
      extract_flow: 60,
    }),
    alerts: [
      makeAlertItem({
        code: "e1",
        severity: "error",
        title: "Bath offline",
        detail: "Lost link",
        unit_key: "slave_4",
        entity_id: "binary_sensor.bath",
        navigation_path: "room-slave-4",
      }),
      makeAlertItem({
        code: "w1",
        severity: "warning",
        title: "Living frost",
        detail: "Paused",
        unit_key: "slave_2",
        entity_id: "binary_sensor.living",
        navigation_path: null,
      }),
      makeAlertItem({
        code: "w2",
        severity: "warning",
        title: "Bedroom filter",
        detail: "Replace",
        unit_key: "slave_3",
        entity_id: null,
        navigation_path: "room-slave-3",
      }),
    ],
    ...overrides,
  });
}

export function makePlainOnlyHousePayload(
  overrides: Partial<HouseOverviewPayload> = {},
): HouseOverviewPayload {
  return makeHouseWithUnits(
    [
      makeHouseUnit({
        key: "slave_2",
        name: "Hall",
        operation_mode_entity_id: null,
        default_sensor_mode: null,
      }),
      makeHouseUnit({
        key: "slave_3",
        name: "Bath",
        operation_mode_entity_id: null,
        default_sensor_mode: null,
      }),
    ],
    overrides,
  );
}

export function makeMixedSensorHousePayload(
  overrides: Partial<HouseOverviewPayload> = {},
): HouseOverviewPayload {
  return makeHouseWithUnits(
    [
      makeHouseUnit({
        key: "slave_2",
        name: "Living",
        operation_mode: "manual",
        default_sensor_mode: "automatic",
      }),
      makeHouseUnit({
        key: "slave_3",
        name: "Bedroom",
        operation_mode: "humidity_control",
        default_sensor_mode: "humidity_control",
      }),
      makeHouseUnit({
        key: "slave_4",
        name: "Bath",
        max_airflow: 97,
        operation_mode: "unbalanced",
        supply_air_flow: 0,
        extract_air_flow: 60,
        operation_mode_entity_id: null,
        default_sensor_mode: null,
      }),
    ],
    overrides,
  );
}
