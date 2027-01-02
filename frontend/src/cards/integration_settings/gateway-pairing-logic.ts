/**
 * Pure offline gateway pairing, QR/R-code parsing, countdown, and status helpers
 * used by `meltem-integration-settings-card` and `<mv-pairing-dialog>`.
 */

import {
  INTEGRATION_SETTINGS_CARD_I18N,
  type IntegrationSettingsCardI18nKey,
} from "../../generated/i18n/integration_settings.ts";
import type {
  GatewayPairingPayload,
  PairingStatusKind,
  UnitSeriesKind,
} from "../../generated/ws_types.ts";
import { type BadgeTone, isPairingActive } from "../gateway_status.ts";
import { tCard } from "../shared.ts";

export { isPairingActive };

export type PairingCodeErrorCode =
  "empty" | "gateway_code_scanned" | "invalid_format" | "invalid_zero_serial";

export type ParsedPairingCodeResult =
  | {
      readonly ok: true;
      readonly serialInt: number;
      readonly serialHex: string;
      readonly appSetupCode: string;
      readonly detectedSeries: UnitSeriesKind | null;
    }
  | {
      readonly ok: false;
      readonly errorCode: PairingCodeErrorCode;
    };

export interface PairingCountdownState {
  readonly remainingSeconds: number | null;
  readonly progressValue: number | null;
  readonly progressMax: number;
}

export interface PairingProfileOption {
  readonly value: string;
  readonly label: string;
}

const _MAX_DATE_MS = 8_640_000_000_000_000;
const _PAIRING_R_TOKEN_RE = /^R([0-9A-F]{6})$/;
const _PAIRING_BARE_SERIAL_RE = /^R?([0-9A-F]{6})$/;
const _PAIRING_DEFAULT_PASS_SECONDS = 45;

function _ownLookup<T>(map: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(map, key) ? map[key] : undefined;
}

function _isValidTimestampMs(ts: number): boolean {
  return Number.isFinite(ts) && Math.abs(ts) <= _MAX_DATE_MS;
}

function _parseIsoTimestamp(iso: string | null | undefined): number | null {
  if (typeof iso !== "string") return null;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : null;
}

function _stripAsciiControlChars(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code > 0x1f && code !== 0x7f) {
      out += raw[i];
    }
  }
  return out;
}

const _PAIRING_CODE_ERROR_LABEL_KEYS: Readonly<
  Record<PairingCodeErrorCode, IntegrationSettingsCardI18nKey>
> = {
  empty: "pairing_code_err_empty",
  gateway_code_scanned: "pairing_code_err_gateway_code_scanned",
  invalid_format: "pairing_code_err_invalid_format",
  invalid_zero_serial: "pairing_code_err_invalid_zero_serial",
};

const _PAIRING_STATUS_LABEL_KEYS: Readonly<
  Record<PairingStatusKind, IntegrationSettingsCardI18nKey>
> = {
  idle: "pairing_status_idle",
  running: "pairing_status_running",
  verifying: "pairing_status_verifying",
  awaiting_completion: "pairing_status_awaiting_completion",
  cancelled: "pairing_status_cancelled",
  failed: "pairing_status_failed",
};

const _PAIRING_STATUS_TONES: Readonly<Record<PairingStatusKind, BadgeTone>> = {
  idle: "muted",
  running: "info",
  verifying: "info",
  awaiting_completion: "ok",
  cancelled: "warn",
  failed: "error",
};

const _PAIRING_ERROR_LABEL_KEYS: Readonly<Record<string, IntegrationSettingsCardI18nKey>> = {
  power_cycle_retry_s: "pairing_err_power_cycle_retry_s",
  no_answer: "pairing_err_no_answer",
  timeout: "pairing_err_timeout",
  gateway_full: "pairing_err_gateway_full",
  node_list_full: "pairing_err_gateway_full",
  binding_error_102: "pairing_err_gateway_full",
  binding_error_103: "pairing_err_address_in_use",
  binding_error_105: "pairing_err_invalid_serial",
  binding_error_201: "pairing_err_invalid_serial",
  invalid_serial: "pairing_err_invalid_serial",
  slot_occupied: "pairing_err_slot_occupied",
  no_free_slot: "pairing_err_no_free_slot",
  verification_timeout: "pairing_err_verification_timeout",
  unexpected_gateway_product_id: "pairing_err_unexpected_gateway_product_id",
  connection_lost: "pairing_err_connection_lost",
  modbus_error: "pairing_err_modbus_error",
  pairing_failed: "pairing_err_generic",
};

const _II_PROFILE_OPTIONS: readonly PairingProfileOption[] = [
  { value: "ii_plain", label: "M-WRG-II" },
  { value: "ii_f", label: "M-WRG-II (-F)" },
  { value: "ii_fc", label: "M-WRG-II (-FC)" },
  { value: "ii_fc_voc", label: "M-WRG-II (O/VOC-AUL)" },
];

const _S_PROFILE_OPTIONS: readonly PairingProfileOption[] = [
  { value: "s_plain", label: "M-WRG-S" },
  { value: "s_f", label: "M-WRG-S (-F)" },
  { value: "s_fc", label: "M-WRG-S (-FC)" },
];

/**
 * Strip ASCII control characters (`[\x00-\x1f\x7f]`) and surrounding whitespace
 * from a scanned or pasted pairing code without altering case.
 */
export function sanitizePairingCodeInput(raw: string): string {
  return _stripAsciiControlChars(raw).trim();
}

/**
 * Parse a Meltem ventilation unit DataMatrix string or 6-digit hex R-code.
 * Maintains strict 1:1 parity with Python `parse_pairing_code`, never echoing raw input.
 */
export function parsePairingCode(raw: string): ParsedPairingCodeResult {
  const cleaned = sanitizePairingCodeInput(raw).toUpperCase();
  if (!cleaned) {
    return { ok: false, errorCode: "empty" };
  }
  if (cleaned.includes("BRDG-") || cleaned.includes("?P")) {
    return { ok: false, errorCode: "gateway_code_scanned" };
  }

  let detectedSeries: UnitSeriesKind | null = null;
  if (cleaned.includes("VMD-22RPS44")) {
    detectedSeries = "m_wrg_ii";
  } else if (cleaned.includes("VMD-22RES22")) {
    detectedSeries = "m_wrg_s";
  }

  let serialHex: string | null = null;
  if (cleaned.includes("?")) {
    for (const token of cleaned.split("?")) {
      const match = _PAIRING_R_TOKEN_RE.exec(token.trim());
      if (match) {
        serialHex = match[1];
        break;
      }
    }
  } else {
    const match = _PAIRING_BARE_SERIAL_RE.exec(cleaned);
    if (match) {
      serialHex = match[1];
    }
  }

  if (serialHex === null) {
    return { ok: false, errorCode: "invalid_format" };
  }

  const serialInt = Number.parseInt(serialHex, 16);
  if (serialInt === 0) {
    return { ok: false, errorCode: "invalid_zero_serial" };
  }

  return {
    ok: true,
    serialInt,
    serialHex,
    appSetupCode: `R${serialHex}`,
    detectedSeries,
  };
}

/** Map a structured pairing code error to its localized Integration Settings i18n key. */
export function pairingCodeErrorLabelKey(
  code: PairingCodeErrorCode,
): IntegrationSettingsCardI18nKey {
  return _PAIRING_CODE_ERROR_LABEL_KEYS[code];
}

/** Map a backend pairing failure error code to localized user-facing text. */
export function pairingErrorMessage(
  errorCode: string | null | undefined,
  lang: string | null | undefined,
): string {
  const code = typeof errorCode === "string" ? errorCode.trim() : "";
  const mappedKey = code ? _ownLookup(_PAIRING_ERROR_LABEL_KEYS, code) : undefined;
  return tCard(INTEGRATION_SETTINGS_CARD_I18N, lang, mappedKey ?? "pairing_err_generic");
}

/** Map a pairing lifecycle status to its localized Integration Settings i18n key. */
export function pairingStatusLabelKey(status: PairingStatusKind): IntegrationSettingsCardI18nKey {
  return _ownLookup(_PAIRING_STATUS_LABEL_KEYS, status) ?? "pairing_status_idle";
}

/** Map a pairing lifecycle status to its semantic badge tone. */
export function pairingStatusTone(status: PairingStatusKind): BadgeTone {
  return _ownLookup(_PAIRING_STATUS_TONES, status) ?? "muted";
}

/** Return true when a pairing session can be resumed in the wizard dialog. */
export function isPairingResumable(
  pairing: Readonly<GatewayPairingPayload> | null | undefined,
): boolean {
  return isPairingActive(pairing) || pairing?.status === "awaiting_completion";
}

/** Return a stable key identifying a failed pairing snapshot, or `null` when not failed. */
export function pairingFailureKey(
  pairing: Readonly<GatewayPairingPayload> | null | undefined,
): string | null {
  if (pairing?.status !== "failed") return null;
  return `${pairing.started_at ?? ""}|${pairing.finished_at ?? ""}|${pairing.error_code ?? ""}|${pairing.slave ?? ""}`;
}

/** Compute live remaining seconds and `<progress>` value/max for the active 45 s pass window. */
export function pairingCountdown(
  pairing: Readonly<GatewayPairingPayload>,
  serverNowMs: number,
): PairingCountdownState {
  if (pairing.status !== "running" || !_isValidTimestampMs(serverNowMs)) {
    return { remainingSeconds: null, progressValue: null, progressMax: 100 };
  }
  const expiresMs = _parseIsoTimestamp(pairing.expires_at_utc);
  if (expiresMs === null) {
    return { remainingSeconds: null, progressValue: null, progressMax: 100 };
  }
  const remainingSeconds = Math.max(0, Math.ceil((expiresMs - serverNowMs) / 1000));
  const totalSeconds = Math.max(_PAIRING_DEFAULT_PASS_SECONDS, remainingSeconds);
  const progressValue = Math.max(0, Math.min(totalSeconds, totalSeconds - remainingSeconds));
  return { remainingSeconds, progressValue, progressMax: totalSeconds };
}

/** Return selectable model profile options filtered to `detectedSeries` when known. */
export function pairingProfileOptions(
  detectedSeries: UnitSeriesKind | null | undefined,
): readonly PairingProfileOption[] {
  if (detectedSeries === "m_wrg_ii") return _II_PROFILE_OPTIONS;
  if (detectedSeries === "m_wrg_s") return _S_PROFILE_OPTIONS;
  return [..._II_PROFILE_OPTIONS, ..._S_PROFILE_OPTIONS];
}
