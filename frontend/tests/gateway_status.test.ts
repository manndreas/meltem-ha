import { describe, expect, it } from "vitest";

import {
  formatGatewayHardwareSubtitle,
  gatewayClockChipSpec,
  isPairingActive,
} from "../src/cards/gateway_status.ts";
import { makeGatewayPairingPayload, makeSystemHealthGateway } from "./helpers/fixtures.ts";

describe("gateway_status", () => {
  it("detects active pairing states", () => {
    expect(isPairingActive(null)).toBe(false);
    expect(isPairingActive(undefined)).toBe(false);
    expect(isPairingActive(makeGatewayPairingPayload({ status: "idle" }))).toBe(false);
    expect(isPairingActive(makeGatewayPairingPayload({ status: "running" }))).toBe(true);
    expect(isPairingActive(makeGatewayPairingPayload({ status: "verifying" }))).toBe(true);
    expect(isPairingActive(makeGatewayPairingPayload({ status: "awaiting_completion" }))).toBe(
      false,
    );
    expect(isPairingActive(makeGatewayPairingPayload({ status: "failed" }))).toBe(false);
    expect(isPairingActive(makeGatewayPairingPayload({ status: "cancelled" }))).toBe(false);
  });

  it("maps gateway clock states to chip specs", () => {
    expect(gatewayClockChipSpec("synced")).toMatchObject({
      labelKey: "clock_synced",
      tone: "ok",
    });
    expect(gatewayClockChipSpec("no_ntp")).toMatchObject({
      labelKey: "clock_no_ntp",
      tone: "warn",
    });
    expect(gatewayClockChipSpec("tz_mismatch")).toMatchObject({
      labelKey: "clock_tz_mismatch",
      tone: "warn",
    });
    expect(gatewayClockChipSpec("clock_drift")).toMatchObject({
      labelKey: "clock_drift",
      tone: "warn",
    });
    expect(gatewayClockChipSpec("unknown")).toBeNull();
    expect(gatewayClockChipSpec(null)).toBeNull();
    expect(gatewayClockChipSpec(undefined)).toBeNull();
    expect(gatewayClockChipSpec("bogus" as never)).toBeNull();
  });

  it("formats hardware and firmware subtitles across English and German locales", () => {
    expect(
      formatGatewayHardwareSubtitle(
        makeSystemHealthGateway({
          model_id: "BRDG-02EM23",
          sw_version: "65332",
          sw_build_date: "2023-10-18",
        }),
        "en",
      ),
    ).toBe("BRDG-02EM23 · FW 65332 (2023-10-18)");
    expect(
      formatGatewayHardwareSubtitle(
        makeSystemHealthGateway({
          model_id: "BRDG-02EM23",
          sw_version: "65332",
          sw_build_date: null,
        }),
        "de",
      ),
    ).toBe("BRDG-02EM23 · FW 65332");
    expect(
      formatGatewayHardwareSubtitle(
        makeSystemHealthGateway({
          model_id: "   ",
          sw_version: "65332",
          sw_build_date: "  ",
        }),
        "en",
      ),
    ).toBe("FW 65332");
    expect(
      formatGatewayHardwareSubtitle(
        makeSystemHealthGateway({
          model_id: null,
          sw_version: null,
          sw_build_date: "2023-10-18",
        }),
        "en",
      ),
    ).toBeNull();
  });
});
