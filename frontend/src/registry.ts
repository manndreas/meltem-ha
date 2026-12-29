/**
 * Safe custom-element and Lovelace Card Picker registration helpers.
 */

import type { CustomCardRegistration } from "./types.ts";

function _isCustomElementRegistry(value: unknown): value is CustomElementRegistry {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as Partial<CustomElementRegistry>).get === "function" &&
    typeof (value as Partial<CustomElementRegistry>).define === "function"
  );
}

function _hasCardType(entry: unknown, cardType: string): boolean {
  return typeof entry === "object" && entry !== null && "type" in entry && entry.type === cardType;
}

function _cloneCardRegistration(card: Readonly<CustomCardRegistration>): CustomCardRegistration {
  // Preserve own property descriptors so dynamic bilingual getters on `CARD_METAS` stay live.
  return Object.defineProperties(
    {},
    Object.getOwnPropertyDescriptors(card),
  ) as CustomCardRegistration;
}

/**
 * Define a custom element if `customElements` is available and `tagName` is not yet registered.
 *
 * Ignores benign concurrent/polyfill re-registration races where `tagName` ends up registered,
 * while rethrowing genuine definition errors (invalid tag name or reused constructor).
 */
export function defineElementOnce(
  tagName: string,
  ctor: CustomElementConstructor,
  options?: ElementDefinitionOptions,
): void {
  const registry: unknown = globalThis.customElements;
  if (!_isCustomElementRegistry(registry) || registry.get(tagName)) return;
  try {
    if (options !== undefined) {
      registry.define(tagName, ctor, options);
    } else {
      registry.define(tagName, ctor);
    }
  } catch (err) {
    if (!registry.get(tagName)) {
      throw err;
    }
  }
}

/**
 * Register a card in Home Assistant's global `window.customCards` Card Picker list once per `type`.
 *
 * Recovers cleanly if `window` is unavailable (SSR) or if third-party scripts left
 * `window.customCards` as a non-array or containing nullish/duplicate entries, and
 * shallow-copies registrations so caller mutations cannot corrupt the global registry.
 */
export function registerCustomCard(card: Readonly<CustomCardRegistration>): void {
  const win: unknown = globalThis.window;
  if (typeof win !== "object" || win === null) return;
  if (typeof card?.type !== "string" || !card.type.trim()) return;
  const targetWin = win as Window;
  let cards: CustomCardRegistration[];
  if (Array.isArray(targetWin.customCards)) {
    cards = targetWin.customCards;
  } else {
    cards = [];
    targetWin.customCards = cards;
  }
  let foundFirst = false;
  for (let i = 0; i < cards.length; ) {
    if (_hasCardType(cards[i], card.type)) {
      if (foundFirst) {
        cards.splice(i, 1);
        continue;
      }
      foundFirst = true;
    }
    i += 1;
  }
  if (!foundFirst) {
    cards.push(_cloneCardRegistration(card));
  }
}
