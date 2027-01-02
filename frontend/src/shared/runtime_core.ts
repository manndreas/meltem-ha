/**
 * Coalesced runtime core barrel for small shared controllers and utilities.
 *
 * Referenced from `cards/base_card.ts` so esbuild merges tiny shared modules
 * into the single lazy card runtime chunk instead of emitting a fan-out of
 * sub-kilobyte Venn-diagram micro-chunks.
 */

import { live } from "lit/directives/live.js";

import {
  formatGatewayHardwareSubtitle,
  gatewayClockChipSpec,
  isPairingActive,
} from "../cards/gateway_status.ts";
import { AnimationVisibilityController } from "../controllers/animation_visibility.ts";
import { CardWidthController } from "../controllers/card_width.ts";
import { ConfirmActionController, MAX_CONFIRM_TIMEOUT_MS } from "../controllers/confirm_action.ts";
import { EscapeController } from "../controllers/escape.ts";
import { IntervalController, MAX_INTERVAL_MS } from "../controllers/interval.ts";
import { OutsidePointerController } from "../controllers/outside_pointer.ts";
import { defineElementOnce, registerCustomCard } from "../registry.ts";
import { dismissFallbackToast, MAX_TOAST_DURATION_MS, showToast } from "../toast.ts";
import {
  disclosureStorageKey,
  loadDisclosureOpen,
  saveDisclosureOpen,
  saveSettingsWorkspaceTarget,
} from "./disclosure_state.ts";
import { unrefTimer } from "./timer.ts";

export { live } from "lit/directives/live.js";
export * from "../cards/gateway_status.ts";
export * from "../controllers/animation_visibility.ts";
export * from "../controllers/card_width.ts";
export * from "../controllers/confirm_action.ts";
export * from "../controllers/escape.ts";
export * from "../controllers/interval.ts";
export * from "../controllers/outside_pointer.ts";
export * from "../registry.ts";
export * from "../toast.ts";
export * from "./disclosure_state.ts";
export * from "./timer.ts";

/** Live reference tuple retained by `MeltemWidgetCard` so esbuild coalesces core chunks. */
export const RUNTIME_CORE_MODULES: readonly unknown[] = Object.freeze([
  unrefTimer,
  disclosureStorageKey,
  loadDisclosureOpen,
  saveDisclosureOpen,
  saveSettingsWorkspaceTarget,
  defineElementOnce,
  registerCustomCard,
  dismissFallbackToast,
  showToast,
  MAX_TOAST_DURATION_MS,
  isPairingActive,
  gatewayClockChipSpec,
  formatGatewayHardwareSubtitle,
  EscapeController,
  OutsidePointerController,
  CardWidthController,
  IntervalController,
  MAX_INTERVAL_MS,
  ConfirmActionController,
  MAX_CONFIRM_TIMEOUT_MS,
  AnimationVisibilityController,
  live,
]);
