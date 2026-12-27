import type { LovelaceCardElement } from "../../src/cards/lazy_wrappers.ts";
import type { HomeAssistant } from "../../src/types.ts";

export type SizedLazyElement = LovelaceCardElement & {
  getCardSize(): number;
  getGridOptions(): Record<string, unknown>;
};

export type HomeAssistantShellEl = HTMLElement & {
  hass?: Pick<HomeAssistant, "language" | "locale">;
};
