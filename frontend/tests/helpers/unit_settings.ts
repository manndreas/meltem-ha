import type { MeltemUnitSettingsCard } from "../../src/cards/unit_settings/unit-settings-card.ts";
import type { UnitSettingsCardConfig } from "../../src/cards/unit_settings/unit-settings-logic.ts";
import { type MockHomeAssistant, type MountedCardWithHass, mountCard } from "./hass.ts";

export const CARD_TAG = "mv-test-unit-settings-card";

export function mountSettingsCard(
  config: UnitSettingsCardConfig | undefined,
  hass: MockHomeAssistant,
): MountedCardWithHass<MeltemUnitSettingsCard>;
export function mountSettingsCard(
  config?: UnitSettingsCardConfig,
  hass?: MockHomeAssistant | null,
): MeltemUnitSettingsCard;
export function mountSettingsCard(
  config?: UnitSettingsCardConfig,
  hass?: MockHomeAssistant | null,
): MeltemUnitSettingsCard {
  return mountCard<MeltemUnitSettingsCard>(CARD_TAG, config, hass);
}

export function requireEl<E extends Element>(host: HTMLElement, selector: string): E {
  const found = host.shadowRoot?.querySelector<E>(selector) ?? null;
  if (!found) {
    throw new Error(`Expected shadow DOM element matching "${selector}"`);
  }
  return found;
}

export function getNumInputs(host: HTMLElement): HTMLInputElement[] {
  return Array.from(
    host.shadowRoot?.querySelectorAll<HTMLInputElement>("input.us-num-input") ?? [],
  );
}

export function getNumInput(host: HTMLElement, index: number): HTMLInputElement {
  const input = getNumInputs(host)[index];
  if (!input) {
    throw new Error(`Expected number input at index ${index}`);
  }
  return input;
}

export function getSaveBtn(card: MeltemUnitSettingsCard): HTMLButtonElement {
  return requireEl<HTMLButtonElement>(card, ".mv-confirm-bar .mv-btn-tonal");
}

export function getValidationAlert(card: HTMLElement): HTMLElement {
  return requireEl<HTMLElement>(card, '[id$="-validation-alert"]');
}

export async function commitInput(
  card: MeltemUnitSettingsCard,
  input: HTMLInputElement,
  value: string,
): Promise<void> {
  input.value = value;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await card.updateComplete;
}
