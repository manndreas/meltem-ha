import { describe, expect, it } from "vitest";

import {
  isPairingActive,
  isPairingResumable,
  pairingCodeErrorLabelKey,
  pairingCountdown,
  pairingErrorMessage,
  pairingFailureKey,
  pairingProfileOptions,
  pairingStatusLabelKey,
  pairingStatusTone,
  parsePairingCode,
  sanitizePairingCodeInput,
} from "../src/cards/integration_settings/gateway-pairing-logic.ts";
import { makeGatewayPairingPayload } from "./helpers/fixtures.ts";

const NOW_MS = Date.parse("2026-12-22T20:00:00Z");

describe("gateway-pairing-logic", () => {
  it("parses Meltem DataMatrix / R-codes with strict 1:1 parity to Python parse_pairing_code", () => {
    const validVectors = [
      [
        "VMD-22RPS44?R0A1B2C?S12345",
        {
          ok: true,
          serialInt: 0x0a1b2c,
          serialHex: "0A1B2C",
          appSetupCode: "R0A1B2C",
          detectedSeries: "m_wrg_ii",
        },
      ],
      [
        "  vmd-22res22?r00ff11\x1d\r\n ",
        {
          ok: true,
          serialInt: 0x00ff11,
          serialHex: "00FF11",
          appSetupCode: "R00FF11",
          detectedSeries: "m_wrg_s",
        },
      ],
      [
        "OTHER?R1234AB",
        {
          ok: true,
          serialInt: 0x1234ab,
          serialHex: "1234AB",
          appSetupCode: "R1234AB",
          detectedSeries: null,
        },
      ],
      [
        "r000001",
        {
          ok: true,
          serialInt: 1,
          serialHex: "000001",
          appSetupCode: "R000001",
          detectedSeries: null,
        },
      ],
      [
        "abcdef",
        {
          ok: true,
          serialInt: 0xabcdef,
          serialHex: "ABCDEF",
          appSetupCode: "RABCDEF",
          detectedSeries: null,
        },
      ],
    ] as const;

    for (const [raw, expected] of validVectors) {
      expect(parsePairingCode(raw)).toEqual(expected);
    }

    expect(sanitizePairingCodeInput("VMD-22RES22?R00FF11\x1d\t")).toBe("VMD-22RES22?R00FF11");
    expect(sanitizePairingCodeInput("  vmd-22res22?r00ff11\x1d\r\n ")).toBe("vmd-22res22?r00ff11");
    expect(sanitizePairingCodeInput("  \x00\x1d\x7f\t\n  ")).toBe("");

    const invalidVectors = [
      ["", "empty"],
      ["   \x1d\x00\n  ", "empty"],
      ["BRDG-02EM23?R0A1B2C", "gateway_code_scanned"],
      ["brdg-02em23?P123456", "gateway_code_scanned"],
      ["FOO?P0A1B2C", "gateway_code_scanned"],
      ["R000000", "invalid_zero_serial"],
      ["000000", "invalid_zero_serial"],
      ["VMD-22RPS44?R000000", "invalid_zero_serial"],
      ["NOT_A_CODE_SECRET_999", "invalid_format"],
      ["R12345", "invalid_format"],
      ["R1234567", "invalid_format"],
      ["VMD-22RPS44?X0A1B2C", "invalid_format"],
    ] as const;

    for (const [raw, errorCode] of invalidVectors) {
      expect(parsePairingCode(raw)).toEqual({ ok: false, errorCode });
    }

    expect(pairingCodeErrorLabelKey("empty")).toBe("pairing_code_err_empty");
    expect(pairingCodeErrorLabelKey("gateway_code_scanned")).toBe(
      "pairing_code_err_gateway_code_scanned",
    );
    expect(pairingCodeErrorLabelKey("invalid_format")).toBe("pairing_code_err_invalid_format");
    expect(pairingCodeErrorLabelKey("invalid_zero_serial")).toBe(
      "pairing_code_err_invalid_zero_serial",
    );
  });

  it("maps pairing status, errors, countdown, and profile options", () => {
    expect(pairingStatusLabelKey("idle")).toBe("pairing_status_idle");
    expect(pairingStatusLabelKey("running")).toBe("pairing_status_running");
    expect(pairingStatusLabelKey("verifying")).toBe("pairing_status_verifying");
    expect(pairingStatusLabelKey("awaiting_completion")).toBe("pairing_status_awaiting_completion");
    expect(pairingStatusLabelKey("cancelled")).toBe("pairing_status_cancelled");
    expect(pairingStatusLabelKey("failed")).toBe("pairing_status_failed");
    expect(pairingStatusLabelKey("unknown" as never)).toBe("pairing_status_idle");

    expect(pairingStatusTone("idle")).toBe("muted");
    expect(pairingStatusTone("running")).toBe("info");
    expect(pairingStatusTone("verifying")).toBe("info");
    expect(pairingStatusTone("awaiting_completion")).toBe("ok");
    expect(pairingStatusTone("cancelled")).toBe("warn");
    expect(pairingStatusTone("failed")).toBe("error");
    expect(pairingStatusTone("unknown" as never)).toBe("muted");

    expect(pairingErrorMessage("power_cycle_retry_s", "en")).toContain("M-WRG-S");
    expect(pairingErrorMessage("no_answer", "de")).toContain("5\u00a0Min.");
    expect(pairingErrorMessage("  timeout  ", "en")).toContain("timed out");
    expect(pairingErrorMessage("binding_error_102", "en")).toContain("15 unit slots");
    expect(pairingErrorMessage("node_list_full", "de")).toContain("15 Geräteplätze");
    expect(pairingErrorMessage("binding_error_103", "en")).toContain("already in use");
    expect(pairingErrorMessage("binding_error_103", "de")).toContain("bereits belegt");
    expect(pairingErrorMessage("binding_error_105", "en")).toContain("serial number");
    expect(pairingErrorMessage("binding_error_201", "de")).toContain("Geräteseriennummer");
    expect(pairingErrorMessage("invalid_serial", "en")).toContain("serial number");
    for (const rawCode of [
      "pairing_failed",
      "binding_error_199",
      "custom_code",
      "",
      null,
      undefined,
    ]) {
      const enMsg = pairingErrorMessage(rawCode, "en");
      const deMsg = pairingErrorMessage(rawCode, "de");
      expect(enMsg).toContain("Pairing could not be completed");
      expect(deMsg).toContain("Kopplung konnte nicht abgeschlossen werden");
      expect(enMsg).not.toMatch(/[a-z]+_[a-z0-9_]+/);
      expect(deMsg).not.toMatch(/[a-z]+_[a-z0-9_]+/);
    }

    expect(pairingFailureKey(null)).toBeNull();
    expect(pairingFailureKey(makeGatewayPairingPayload({ status: "running" }))).toBeNull();
    expect(
      pairingFailureKey(
        makeGatewayPairingPayload({
          status: "failed",
          started_at: "2026-12-22T19:59:00Z",
          finished_at: "2026-12-22T19:59:45Z",
          error_code: "no_answer",
          slave: 4,
        }),
      ),
    ).toBe("2026-12-22T19:59:00Z|2026-12-22T19:59:45Z|no_answer|4");
    expect(
      pairingFailureKey(
        makeGatewayPairingPayload({
          status: "failed",
          started_at: null,
          finished_at: null,
          error_code: null,
          slave: null,
        }),
      ),
    ).toBe("|||");

    expect(isPairingActive(makeGatewayPairingPayload({ status: "running" }))).toBe(true);
    expect(isPairingResumable(null)).toBe(false);
    expect(isPairingResumable(makeGatewayPairingPayload({ status: "running" }))).toBe(true);
    expect(isPairingResumable(makeGatewayPairingPayload({ status: "awaiting_completion" }))).toBe(
      true,
    );
    expect(isPairingResumable(makeGatewayPairingPayload({ status: "failed" }))).toBe(false);

    expect(
      pairingCountdown(
        makeGatewayPairingPayload({ status: "idle", expires_at_utc: "2026-12-22T20:01:00Z" }),
        NOW_MS,
      ),
    ).toEqual({ remainingSeconds: null, progressValue: null, progressMax: 100 });
    expect(
      pairingCountdown(
        makeGatewayPairingPayload({ status: "running", expires_at_utc: "2026-12-22T20:01:00Z" }),
        Number.NaN,
      ),
    ).toEqual({ remainingSeconds: null, progressValue: null, progressMax: 100 });
    expect(
      pairingCountdown(
        makeGatewayPairingPayload({ status: "running", expires_at_utc: null }),
        NOW_MS,
      ),
    ).toEqual({ remainingSeconds: null, progressValue: null, progressMax: 100 });
    expect(
      pairingCountdown(
        makeGatewayPairingPayload({
          status: "running",
          started_at: "2026-12-22T19:59:30Z",
          expires_at_utc: "2026-12-22T20:00:15Z",
          total_passes: 1,
        }),
        NOW_MS,
      ),
    ).toEqual({ remainingSeconds: 15, progressValue: 30, progressMax: 45 });
    expect(
      pairingCountdown(
        makeGatewayPairingPayload({
          status: "running",
          started_at: null,
          expires_at_utc: "2026-12-22T19:59:00Z",
          total_passes: 0,
        }),
        NOW_MS,
      ),
    ).toEqual({ remainingSeconds: 0, progressValue: 45, progressMax: 45 });
    expect(
      pairingCountdown(
        makeGatewayPairingPayload({
          status: "running",
          started_at: null,
          expires_at_utc: "2026-12-22T20:01:00Z",
          total_passes: 1,
        }),
        NOW_MS,
      ),
    ).toEqual({ remainingSeconds: 60, progressValue: 0, progressMax: 60 });

    expect(pairingProfileOptions("m_wrg_ii").map((p) => p.value)).toEqual([
      "ii_plain",
      "ii_f",
      "ii_fc",
      "ii_fc_voc",
    ]);
    expect(pairingProfileOptions("m_wrg_s").map((p) => p.value)).toEqual([
      "s_plain",
      "s_f",
      "s_fc",
    ]);
    expect(pairingProfileOptions(null)).toHaveLength(7);
  });
});
