import { expect } from "vitest";

import type { MeltemRoomCard } from "../../src/cards/room/room-card.ts";
import type { RoomCardConfig } from "../../src/cards/room/room-logic.ts";
import type { MeltemAirflowSlider } from "../../src/components/airflow_slider.ts";
import type { RoomOverviewPayload } from "../../src/generated/ws_types.ts";
import { makeRoomPayload } from "./fixtures.ts";
import { makeSubHass, mountCard, type SubHassOptions, settle } from "./hass.ts";

export const CARD_TAG = "mv-test-room-card";

export function shadowOf(card: MeltemRoomCard): ShadowRoot {
  const root = card.shadowRoot;
  if (!root) {
    throw new Error("Expected MeltemRoomCard to have an open shadowRoot");
  }
  return root;
}

export function queryRequired<T extends Element = HTMLElement>(
  card: MeltemRoomCard,
  selector: string,
): T {
  const el = shadowOf(card).querySelector<T>(selector);
  if (!el) {
    throw new Error(`Expected element matching "${selector}" in MeltemRoomCard shadowRoot`);
  }
  return el;
}

export function queryButton(card: MeltemRoomCard, selector: string): HTMLButtonElement {
  return queryRequired<HTMLButtonElement>(card, selector);
}

export function queryButtonByText(
  card: MeltemRoomCard,
  selector: string,
  text: string,
): HTMLButtonElement {
  const match = Array.from(shadowOf(card).querySelectorAll<HTMLButtonElement>(selector)).find(
    (btn) =>
      btn.textContent?.trim() === text ||
      btn.querySelector("span:not(.mv-menu-item-meta):not(.mv-sr-only)")?.textContent?.trim() ===
        text,
  );
  if (!match) {
    throw new Error(`Expected button "${selector}" with text "${text}"`);
  }
  return match;
}

export function querySlider(
  card: MeltemRoomCard,
  selector = "mv-airflow-slider",
): MeltemAirflowSlider {
  return queryRequired<MeltemAirflowSlider>(card, selector);
}

export function querySliders(
  card: MeltemRoomCard,
  selector = "mv-airflow-slider",
): MeltemAirflowSlider[] {
  return Array.from(shadowOf(card).querySelectorAll<MeltemAirflowSlider>(selector));
}

export function dispatchSlider(
  slider: Element,
  type: "airflow-preview" | "airflow-commit",
  value: number,
): CustomEvent<{ value: number }> {
  const event = new CustomEvent<{ value: number }>(type, {
    detail: { value },
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  slider.dispatchEvent(event);
  return event;
}

export function dispatchSliderCancel(slider: Element): void {
  slider.dispatchEvent(new CustomEvent("airflow-cancel", { bubbles: true, composed: true }));
}

export function setRawConfig(card: MeltemRoomCard, raw: unknown): void {
  card.setConfig(raw as RoomCardConfig);
}

export async function mountSubscribedRoomCard(
  payloadOverrides: Partial<RoomOverviewPayload> = {},
  config: RoomCardConfig = { unit: "slave_2", layout: "full" },
  subOptions: SubHassOptions = {},
) {
  const sub = makeSubHass(makeRoomPayload(payloadOverrides), subOptions);
  const card = mountCard<MeltemRoomCard>(CARD_TAG, config, sub.hass);
  await settle(card);
  expect(shadowOf(card).querySelector(".mv-room-card")).not.toBeNull();
  return { card, ...sub };
}
