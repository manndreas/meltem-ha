import { expect } from "vitest";

import {
  MeltemSystemHealthCard,
  type SystemHealthCardConfig,
} from "../../src/cards/system_health/system-health-card.ts";
import type { SystemHealthCumulativeCountersPayload } from "../../src/generated/ws_types.ts";
import type { HomeAssistant } from "../../src/types.ts";
import { makeSystemHealthCumulative } from "./fixtures.ts";
import { type MountedCardWithHass, mountCard } from "./hass.ts";

export const CARD_TAG = "mv-test-system-health-card";

export const WS_TYPE = "meltem_ventilation/system_health";

export function mountHealthCard(
  config: SystemHealthCardConfig | undefined,
  hass: HomeAssistant,
): MountedCardWithHass<MeltemSystemHealthCard>;
export function mountHealthCard(
  config?: SystemHealthCardConfig,
  hass?: HomeAssistant | null,
): MeltemSystemHealthCard;
export function mountHealthCard(
  config?: SystemHealthCardConfig,
  hass?: HomeAssistant | null,
): MeltemSystemHealthCard {
  return mountCard<MeltemSystemHealthCard>(CARD_TAG, config, hass);
}

export function query<T extends Element = HTMLElement>(
  root: ParentNode | MeltemSystemHealthCard,
  selector: string,
): T | null {
  const scope = root instanceof MeltemSystemHealthCard ? root.shadowRoot : root;
  return scope?.querySelector<T>(selector) ?? null;
}

export function queryAll<T extends Element = HTMLElement>(
  root: ParentNode | MeltemSystemHealthCard,
  selector: string,
): T[] {
  const scope = root instanceof MeltemSystemHealthCard ? root.shadowRoot : root;
  return Array.from(scope?.querySelectorAll<T>(selector) ?? []);
}

export function mustQuery<T extends Element = HTMLElement>(
  root: ParentNode | MeltemSystemHealthCard,
  selector: string,
): T {
  const el = query<T>(root, selector);
  expect(el, `Expected element matching ${selector}`).not.toBeNull();
  if (!el) {
    throw new Error(`Expected element matching ${selector}`);
  }
  return el;
}

export function makeResetCumulative(
  overrides: Partial<SystemHealthCumulativeCountersPayload> = {},
): SystemHealthCumulativeCountersPayload {
  return makeSystemHealthCumulative({
    any_enabled: true,
    modbus_attempts_total: 100,
    reset_button_entity_id: "button.gw_reset",
    entities: {
      gateway_modbus_attempts_total: "sensor.gw_attempts",
      gateway_reset_diagnostics: "button.gw_reset",
    },
    ...overrides,
  });
}
