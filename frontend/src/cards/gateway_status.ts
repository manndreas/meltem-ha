/**
 * Shared gateway hardware, clock-status, and active-pairing helpers used by
 * both `meltem-system-health-card` and `meltem-integration-settings-card`.
 *
 * Intentionally imports only `COMMON_UI_I18N` and `ws_types.ts` so neither
 * card pulls the other card's translation catalog into its bundle chunk.
 */

import { COMMON_UI_I18N, type CommonUiI18nKey } from "../generated/i18n/common.ts";
import type {
  GatewayClockStateKind,
  GatewayPairingPayload,
  SystemHealthGatewayPayload,
} from "../generated/ws_types.ts";
import { tCard } from "./shared.ts";

export type BadgeTone = "ok" | "warn" | "error" | "info" | "muted";

export type GatewayHardwareInfo = Pick<
  SystemHealthGatewayPayload,
  "model_id" | "sw_version" | "sw_build_date"
>;

export interface GatewayClockChipSpec {
  readonly labelKey: CommonUiI18nKey;
  readonly tone: BadgeTone;
  readonly icon: string;
}

const _GATEWAY_CLOCK_CHIP_SPECS: Readonly<
  Record<Exclude<GatewayClockStateKind, "unknown">, GatewayClockChipSpec>
> = {
  synced: { labelKey: "clock_synced", tone: "ok", icon: "mdi:clock-check-outline" },
  no_ntp: { labelKey: "clock_no_ntp", tone: "warn", icon: "mdi:clock-alert-outline" },
  tz_mismatch: { labelKey: "clock_tz_mismatch", tone: "warn", icon: "mdi:clock-edit-outline" },
  clock_drift: { labelKey: "clock_drift", tone: "warn", icon: "mdi:clock-alert-outline" },
};

function _cleanText(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

/** Return true while the gateway is actively executing RF binding or post-bind verification. */
export function isPairingActive(
  pairing: Readonly<GatewayPairingPayload> | null | undefined,
): boolean {
  return pairing?.status === "running" || pairing?.status === "verifying";
}

/** Map a gateway clock state to its chip icon/tone/label key, or `null` when unknown. */
export function gatewayClockChipSpec(
  status: GatewayClockStateKind | null | undefined,
): GatewayClockChipSpec | null {
  if (!status || status === "unknown") return null;
  return Object.hasOwn(_GATEWAY_CLOCK_CHIP_SPECS, status)
    ? _GATEWAY_CLOCK_CHIP_SPECS[status]
    : null;
}

/** Format a compact hardware/firmware subtitle (`BRDG-02EM23 · FW 65332 (2023-10-18)`) when available. */
export function formatGatewayHardwareSubtitle(
  gw: Readonly<GatewayHardwareInfo>,
  lang: string | null | undefined,
): string | null {
  const model = _cleanText(gw.model_id);
  const version = _cleanText(gw.sw_version);
  const buildDate = _cleanText(gw.sw_build_date);
  const parts: string[] = [];
  if (model) parts.push(model);
  if (version) {
    parts.push(
      buildDate
        ? tCard(COMMON_UI_I18N, lang, "gateway_hw_fw_dated", {
            version,
            date: buildDate,
          })
        : tCard(COMMON_UI_I18N, lang, "gateway_hw_fw", { version }),
    );
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}
