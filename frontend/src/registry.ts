/**
 * Safe custom-element and Lovelace Card Picker registration helpers.
 */

import type { CustomCardRegistration } from "./types.ts";

export function defineElementOnce(tagName: string, ctor: CustomElementConstructor): void {
  if (typeof customElements !== "undefined" && !customElements.get(tagName)) {
    customElements.define(tagName, ctor);
  }
}

export function registerCustomCard(card: CustomCardRegistration): void {
  if (typeof window === "undefined") return;
  window.customCards = window.customCards || [];
  if (!window.customCards.some((c) => c.type === card.type)) {
    window.customCards.push(card);
  }
}
