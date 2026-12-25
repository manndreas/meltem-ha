/**
 * Safe custom-element and Lovelace Card Picker registration helpers.
 */

import type { CustomCardRegistration } from "./types.ts";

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
  const registry: CustomElementRegistry | undefined = globalThis.customElements;
  if (!registry || registry.get(tagName)) return;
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
 * `window.customCards` as a non-array or containing nullish entries.
 */
export function registerCustomCard(card: CustomCardRegistration): void {
  const win: Window | undefined = globalThis.window;
  if (!win) return;
  if (!Array.isArray(win.customCards)) {
    win.customCards = [];
  }
  const cards = win.customCards;
  if (
    !cards.some((entry: CustomCardRegistration | null | undefined) => entry?.type === card.type)
  ) {
    cards.push(card);
  }
}
