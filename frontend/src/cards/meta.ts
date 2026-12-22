/**
 * Lit-free static metadata for Meltem Modbus Lovelace cards.
 *
 * Single source of truth shared by the eager lazy shells (`lazy_wrappers.ts`)
 * and each card class's `getStubConfig()` / `getConfigForm()`. Cards are added
 * here as they ship in Phases 2–5.
 */

import type { CustomCardRegistration } from "../types.ts";

export interface CardMeta {
  tagName: string;
  card: CustomCardRegistration;
  stubConfig: () => Record<string, unknown>;
  configForm?: () => Record<string, unknown>;
  cardSize: number;
  gridOptions: Record<string, unknown>;
}

export const CARD_METAS: readonly CardMeta[] = [];

/** Look up `tagName` in `metas`; throws loudly on drift or typos. */
export function findCardMeta(metas: readonly CardMeta[], tagName: string): CardMeta {
  const meta = metas.find((m) => m.tagName === tagName);
  if (!meta) throw new Error(`Unknown Meltem card tag: ${tagName}`);
  return meta;
}

/** Return the metadata for `tagName`; throws on unknown tags so drift fails loudly in tests. */
export function cardMeta(tagName: string): CardMeta {
  return findCardMeta(CARD_METAS, tagName);
}
