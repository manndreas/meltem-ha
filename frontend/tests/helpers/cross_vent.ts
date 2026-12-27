import { expect, vi } from "vitest";

import type { MeltemCrossVentilationCard } from "../../src/cards/cross_vent/cross-vent-card.ts";
import type {
  CrossVentCardConfig,
  CrossVentLocalFavorite,
  CrossVentRole,
} from "../../src/cards/cross_vent/cross-vent-logic.ts";
import type { CrossVentilationPayload } from "../../src/generated/ws_types.ts";
import {
  type MountedCardWithHass,
  makeSubHass,
  mountCard,
  type SubHassHandle,
  type SubHassOptions,
} from "./hass.ts";

export type MountedCrossVentCard = MountedCardWithHass<MeltemCrossVentilationCard>;

export function queryRequired<T extends Element = HTMLElement>(
  host: { shadowRoot: ShadowRoot | null },
  selector: string,
): T {
  const el = host.shadowRoot?.querySelector<T>(selector);
  if (!el) {
    throw new Error(`Expected element matching "${selector}" in shadowRoot`);
  }
  return el;
}

export function clickButton(
  host: { shadowRoot: ShadowRoot | null },
  selector: string,
): HTMLButtonElement {
  const btn = queryRequired<HTMLButtonElement>(host, selector);
  btn.click();
  return btn;
}

export async function setUnitRole(
  card: MeltemCrossVentilationCard,
  unitKey: string,
  role: CrossVentRole,
): Promise<void> {
  clickButton(card, `[data-unit-key="${unitKey}"] .role-${role}`);
  await card.updateComplete;
}

export async function mountSubCrossVentCard(
  payload: CrossVentilationPayload,
  config: CrossVentCardConfig = { show_header: true },
  options: SubHassOptions = {},
  waitSelector = ".mv-cv-unit-row",
): Promise<SubHassHandle<CrossVentilationPayload> & { card: MountedCrossVentCard }> {
  const sub = makeSubHass(payload, options);
  const card = mountCard<MeltemCrossVentilationCard>("mv-test-cross-vent-card", config, sub.hass);
  await vi.waitFor(() => {
    expect(card.shadowRoot?.querySelector(waitSelector)).not.toBeNull();
  });
  await card.updateComplete;
  return { card, ...sub };
}

export function makeSeedFavorites(count: number, prefix = "Fav"): CrossVentLocalFavorite[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `fav_${idx + 1}`,
    name: `${prefix} ${idx + 1}`,
    supply_units: ["slave_2"],
    extract_units: ["slave_3"],
    airflow: 35,
    balance_airflow: true,
  }));
}

export function withLocalStorageDescriptor(
  target: typeof globalThis | Window,
  descriptor: PropertyDescriptor,
  fn: () => void,
): void {
  const origDesc = Object.getOwnPropertyDescriptor(target, "localStorage");
  try {
    Object.defineProperty(target, "localStorage", { configurable: true, ...descriptor });
    fn();
  } finally {
    if (origDesc) {
      Object.defineProperty(target, "localStorage", origDesc);
    }
  }
}
