import { describe, expect, it, vi } from "vitest";

import { MeltemClimateChartCard } from "../src/cards/climate_chart/climate-chart-card.ts";
import { MeltemClimateMatrixCard } from "../src/cards/climate_matrix/climate-matrix-card.ts";
import { MeltemCrossVentilationCard } from "../src/cards/cross_vent/cross-vent-card.ts";
import { MeltemFilterMaintenanceCard } from "../src/cards/filters/filter-maintenance-card.ts";
import { MeltemHouseControlCard } from "../src/cards/house/house-card.ts";
import { MeltemHeatRecoveryCard } from "../src/cards/hrv/hrv-card.ts";
import {
  createLazyCardClass,
  type LazyCardConstructor,
  type LovelaceCardElement,
  registerAllLazyCards,
  registerLazyCard,
} from "../src/cards/lazy_wrappers.ts";
import {
  CARD_METAS,
  type CardConfigForm,
  cardMeta,
  findCardMeta,
  resolveCardSize,
  resolveGridOptions,
} from "../src/cards/meta.ts";
import { MeltemRoomCard } from "../src/cards/room/room-card.ts";
import {
  buildEntityWatchKey,
  buildSensorReturnTargets,
  callHaService,
  canNavigateRoom,
  co2ChipTone,
  computeWriteStatusBadge,
  dispatchMoreInfo,
  focusShadowElement,
  formatDehumTooltip,
  handleSpaLinkClick,
  isSensorCapableUnit,
  isSensorControlledOperationMode,
  isTerminalWriteIssue,
  navigateToLovelacePath,
  normalizeTargetRef,
  planSensorReturn,
  resolveCardLabels,
  resolveCardLang,
  resolveNavigationPath,
  resolveRoomHref,
  runSequentialUnitWrites,
  tCard,
} from "../src/cards/shared.ts";
import { MeltemSystemHealthCard } from "../src/cards/system_health/system-health-card.ts";
import { MeltemUnitSettingsCard } from "../src/cards/unit_settings/unit-settings-card.ts";
import { defaultErrorFallback, extractHaErrorCode, extractHaErrorMessage } from "../src/errors.ts";
import { COMMON_UI_I18N } from "../src/generated/i18n/common.ts";
import { defineElementOnce, registerCustomCard } from "../src/registry.ts";
import {
  convertTemperature,
  detectLang,
  formatAirflow,
  formatDashSep,
  formatDateTime,
  formatDecimal,
  formatInteger,
  formatPercent,
  formatSignedDecimal,
  formatSignedTemperatureDelta,
  formatTemperature,
  isGermanLang,
  resolveIntlLocale,
  resolveTemperatureUnit,
} from "../src/shared/format.ts";
import { type TimerHandle, unrefTimer } from "../src/shared/timer.ts";
import {
  MeltemDashboardStrategy,
  MeltemSectionStrategy,
  MeltemViewStrategy,
} from "../src/strategy.ts";
import {
  dismissFallbackToast,
  type HassNotificationDetail,
  showToast,
  type ToastOptions,
} from "../src/toast.ts";
import type { HomeAssistant } from "../src/types.ts";
import {
  captureEvents,
  createDeferred,
  makeMockHass,
  mockCallService,
  mockCallWS,
  settle,
} from "./helpers/hass.ts";

type CardWithFormCtor = {
  getStubConfig(): Record<string, unknown>;
  getConfigForm?: () => CardConfigForm | Record<string, unknown>;
};

type DirectCardCtor = CardWithFormCtor &
  (new () => HTMLElement & {
    getCardSize(): number;
    getGridOptions(): Record<string, unknown>;
  });

type SizedLazyElement = LovelaceCardElement & {
  getCardSize(): number;
  getGridOptions(): Record<string, unknown>;
};

type HomeAssistantShellEl = HTMLElement & {
  hass?: Pick<HomeAssistant, "language" | "locale">;
};

function requireCardConfigForm(
  form: CardConfigForm | Record<string, unknown> | undefined,
  label: string,
): Required<CardConfigForm> {
  const candidate = form as Partial<CardConfigForm> | undefined;
  expect(Array.isArray(candidate?.schema), `missing schema for ${label}`).toBe(true);
  expect(candidate?.computeLabel, `missing computeLabel for ${label}`).toBeTypeOf("function");
  expect(candidate?.computeHelper, `missing computeHelper for ${label}`).toBeTypeOf("function");
  if (!Array.isArray(candidate?.schema) || !candidate.computeLabel || !candidate.computeHelper) {
    throw new Error(`Incomplete configForm for ${label}`);
  }
  return {
    schema: candidate.schema,
    computeLabel: candidate.computeLabel,
    computeHelper: candidate.computeHelper,
  };
}

function getSelectOptions(
  form: CardConfigForm,
  fieldName: string,
): ReadonlyArray<{ readonly value: string; readonly label: string }> | undefined {
  const selector = form.schema.find((f) => f.name === fieldName)?.selector;
  return selector && "select" in selector ? selector.select.options : undefined;
}

describe("errors", () => {
  it("extracts messages from Error, strings, HA objects, nested errors, codes, and fallback", () => {
    expect(extractHaErrorMessage(new Error("  Modbus timeout "))).toBe("Modbus timeout");
    expect(extractHaErrorMessage(new Error(""))).toBe("Error");
    expect(extractHaErrorMessage("  Plain failure  ")).toBe("Plain failure");
    expect(extractHaErrorMessage("   ", "Fallback")).toBe("Fallback");
    expect(extractHaErrorMessage({ message: "Write refused" })).toBe("Write refused");
    expect(extractHaErrorMessage({ error: { message: "Nested err" } })).toBe("Nested err");
    expect(extractHaErrorMessage({ error: "String err" })).toBe("String err");
    expect(extractHaErrorMessage({ code: "invalid_format" })).toBe("invalid_format");
    expect(extractHaErrorMessage({ detail: 42 })).toBe('{"detail":42}');
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(extractHaErrorMessage(circular, "Cycle")).toBe("Cycle");
    expect(extractHaErrorMessage(null, "Empty")).toBe("Empty");
    expect(defaultErrorFallback("de-DE")).toBe("Unbekannter Fehler");
    expect(defaultErrorFallback("en")).toBe("Unknown error");
    expect(extractHaErrorMessage(null, undefined, "de")).toBe("Unbekannter Fehler");
  });

  it("extracts HA WebSocket, REST/body, service-call messages and error codes consistently", () => {
    expect(extractHaErrorMessage({ code: "home_assistant_error", message: "Modbus timeout" })).toBe(
      "Modbus timeout",
    );
    expect(extractHaErrorCode({ code: "home_assistant_error", message: "Modbus timeout" })).toBe(
      "home_assistant_error",
    );
    expect(
      extractHaErrorMessage({ error: { code: "unknown_command", message: "Unknown command" } }),
    ).toBe("Unknown command");
    expect(
      extractHaErrorCode({ error: { code: "unknown_command", message: "Unknown command" } }),
    ).toBe("unknown_command");
    expect(extractHaErrorMessage({ error: { code: "unknown_command" } })).toBe("unknown_command");
    expect(extractHaErrorMessage({ error: { code: "unknown_command", message: " \n " } })).toBe(
      "unknown_command",
    );
    expect(
      extractHaErrorMessage({
        error: "Response error: 400",
        status_code: 400,
        body: { message: "Supply airflow out of range" },
      }),
    ).toBe("Supply airflow out of range");
    expect(
      extractHaErrorMessage({
        error: "Response error: 500",
        status_code: 500,
        body: "   ",
      }),
    ).toBe("Response error: 500");
    expect(
      extractHaErrorMessage({
        status_code: 503,
        body: "  Service Unavailable\r\n",
      }),
    ).toBe("Service Unavailable");
    expect(
      extractHaErrorMessage({
        status_code: 400,
        body: { error: { code: "service_validation_error", message: "Invalid level" } },
      }),
    ).toBe("Invalid level");
    expect(
      extractHaErrorCode({
        status_code: 400,
        body: { error: { code: "service_validation_error" } },
      }),
    ).toBe("service_validation_error");
    expect(
      extractHaErrorMessage({
        error: { code: "bad_request" },
        body: { message: "Body detail wins over code" },
      }),
    ).toBe("Body detail wins over code");
    expect(extractHaErrorCode({ code: "   ", error: { code: "  unauthorized\n" } })).toBe(
      "unauthorized",
    );
    expect(extractHaErrorCode(null)).toBeNull();
    expect(extractHaErrorCode(undefined)).toBeNull();
    expect(extractHaErrorCode("unknown_command")).toBeNull();
    expect(extractHaErrorCode(500)).toBeNull();
    expect(extractHaErrorCode(new Error("plain"))).toBeNull();
    expect(extractHaErrorCode(new DOMException("Aborted", "AbortError"))).toBeNull();
    expect(extractHaErrorCode(Object.assign(new Error("boom"), { code: "ECONNRESET" }))).toBe(
      "ECONNRESET",
    );
    expect(
      extractHaErrorCode(
        new Error("wrapped", { cause: { code: "timeout", message: "Timed out" } }),
      ),
    ).toBe("timeout");
  });

  it("handles DOMException, Error cause chains, cross-realm error-like values, and blank names", () => {
    expect(extractHaErrorMessage(new DOMException("Operation aborted", "AbortError"))).toBe(
      "Operation aborted",
    );
    expect(extractHaErrorMessage(new DOMException("", "AbortError"))).toBe("AbortError");
    expect(extractHaErrorMessage(new DOMException(" \t\n ", "TimeoutError"))).toBe("TimeoutError");
    expect(extractHaErrorMessage(new Error("", { cause: new Error("Socket closed") }))).toBe(
      "Socket closed",
    );
    expect(extractHaErrorMessage(new Error("Top failure", { cause: new Error("Inner") }))).toBe(
      "Top failure",
    );
    expect(extractHaErrorMessage(new Error("", { cause: { message: "Gateway busy" } }))).toBe(
      "Gateway busy",
    );
    expect(extractHaErrorMessage(new Error("", { cause: { code: "timeout" } }))).toBe("timeout");
    expect(extractHaErrorMessage({ error: new DOMException("", "AbortError") })).toBe("AbortError");

    const blankErr = new Error("   ");
    blankErr.name = "   ";
    expect(extractHaErrorMessage(blankErr, undefined, "de")).toBe("Unbekannter Fehler");
    expect(extractHaErrorMessage(blankErr, undefined, "en")).toBe("Unknown error");
    expect(extractHaErrorMessage({ error: blankErr }, undefined, "de")).toBe("Unbekannter Fehler");

    const realmErr = {
      [Symbol.toStringTag]: "Error",
      name: "CrossRealmError",
      message: "",
    };
    const realmDomErr = {
      [Symbol.toStringTag]: "DOMException",
      name: "NetworkError",
      message: "  ",
    };
    expect(extractHaErrorMessage(realmErr)).toBe("CrossRealmError");
    expect(extractHaErrorMessage(realmDomErr)).toBe("NetworkError");
    expect(extractHaErrorMessage({ name: "Living Room" })).toBe('{"name":"Living Room"}');
  });

  it("normalizes whitespace/control chars, preserves NBSP, localizes fallbacks, and survives hostile objects", () => {
    expect(
      extractHaErrorMessage("  Line 1\r\n\tLine 2\u2028Line 3\u2029\u0000\u0007\u001b  "),
    ).toBe("Line 1 Line 2 Line 3");
    expect(extractHaErrorMessage("Zuluft: 40\u00a0m³/h\nfehlt")).toBe("Zuluft: 40\u00a0m³/h fehlt");
    expect(extractHaErrorMessage("\u0000\u0007\r\n\t  ", undefined, "de-AT")).toBe(
      "Unbekannter Fehler",
    );
    expect(extractHaErrorMessage(null, "   ", "de_CH")).toBe("Unbekannter Fehler");
    expect(extractHaErrorMessage(null, "", "en-US")).toBe("Unknown error");
    expect(extractHaErrorMessage(null, "  Custom fallback\n ", "de")).toBe("Custom fallback");
    expect(defaultErrorFallback(null)).toBe("Unknown error");
    expect(defaultErrorFallback(undefined)).toBe("Unknown error");
    expect(defaultErrorFallback("de")).toBe("Unbekannter Fehler");
    expect(defaultErrorFallback("fr")).toBe("Unknown error");

    for (const primitive of [undefined, 0, 404, false, Symbol("err"), () => {}]) {
      expect(extractHaErrorMessage(primitive, "Fallback")).toBe("Fallback");
    }

    const nullProto = Object.assign(Object.create(null) as Record<string, unknown>, {
      message: "Null-proto error",
    });
    expect(extractHaErrorMessage(nullProto)).toBe("Null-proto error");
    expect(extractHaErrorMessage(Object.create(null), "Empty")).toBe("Empty");
    expect(extractHaErrorMessage({}, "Empty")).toBe("Empty");
    expect(extractHaErrorMessage([], "Empty")).toBe("Empty");
    expect(extractHaErrorMessage({ message: "   " }, "Empty")).toBe("Empty");
    expect(extractHaErrorMessage({ code: "  ", message: "" }, undefined, "de")).toBe(
      "Unbekannter Fehler",
    );
    expect(extractHaErrorMessage({ error: "   " }, "Empty")).toBe("Empty");
    expect(extractHaErrorMessage({ error: { message: " \n " } }, "Empty")).toBe("Empty");
    expect(extractHaErrorMessage({ error: {} }, "Empty")).toBe("Empty");
    expect(extractHaErrorMessage({ body: "   " }, "Empty")).toBe("Empty");
    expect(extractHaErrorMessage({ error: { detail: 42 } })).toBe('{"error":{"detail":42}}');
    expect(extractHaErrorMessage({ a: undefined }, "Empty")).toBe("Empty");
    expect(extractHaErrorMessage({ toJSON: () => [] }, "Empty")).toBe("Empty");
    expect(extractHaErrorMessage({ toJSON: () => undefined }, "Empty")).toBe("Empty");
    expect(extractHaErrorMessage({ value: 1n }, "BigInt")).toBe("BigInt");

    const { proxy: revoked, revoke } = Proxy.revocable({}, {});
    revoke();
    expect(extractHaErrorMessage(revoked, "Revoked")).toBe("Revoked");

    const nestedCycle: Record<string, unknown> = {};
    nestedCycle.error = nestedCycle;
    expect(extractHaErrorMessage(nestedCycle, "Cycle")).toBe("Cycle");
    expect(extractHaErrorCode(nestedCycle)).toBeNull();

    const causeCycle = new Error("");
    causeCycle.cause = causeCycle;
    expect(extractHaErrorMessage(causeCycle)).toBe("Error");

    let deepMsg: Record<string, unknown> = { message: "Too deep", code: "deep_code" };
    for (let i = 0; i < 7; i += 1) {
      deepMsg = { error: deepMsg };
    }
    expect(extractHaErrorCode(deepMsg)).toBeNull();
    expect(extractHaErrorMessage(deepMsg, "TooDeep")).toBe("TooDeep");

    const throwingGetter = { code: "timeout" };
    Object.defineProperty(throwingGetter, "message", {
      get() {
        throw new Error("boom");
      },
    });
    expect(extractHaErrorMessage(throwingGetter)).toBe("timeout");

    const hostileTag = {};
    Object.defineProperty(hostileTag, Symbol.toStringTag, {
      get() {
        throw new Error("tag boom");
      },
    });
    expect(extractHaErrorMessage(hostileTag, "Safe")).toBe("Safe");
  });
});

describe("format & shared utilities", () => {
  it("formats numbers, percentages, and airflows by locale", () => {
    expect(isGermanLang("de-AT")).toBe(true);
    expect(isGermanLang("en-US")).toBe(false);
    expect(resolveIntlLocale("de")).toBe("de-DE");
    expect(resolveIntlLocale("de_AT")).toBe("de-AT");
    expect(resolveIntlLocale("en")).toBe("en-GB");
    expect(resolveIntlLocale("")).toBe("en-GB");
    expect(resolveIntlLocale("en-US")).toBe("en-US");
    expect(formatDecimal(84.7, 1, "en")).toBe("84.7");
    expect(formatDecimal(84.7, 1, "de")).toBe("84,7");
    expect(formatDecimal(-2.5, 1, "de")).toBe("−2,5");
    expect(formatDecimal(-0.04, 1, "en")).toBe("0.0");
    expect(formatDecimal(Number.NaN, 1, "en")).toBe("—");
    expect(formatSignedDecimal(15.1, 1, "de")).toBe("+15,1");
    expect(formatSignedDecimal(-2.4, 1, "en")).toBe("−2.4");
    expect(formatSignedDecimal(-0.04, 1, "de")).toBe("0,0");
    expect(formatSignedDecimal(Number.NaN, 1, "en")).toBe("—");
    expect(formatInteger(12480, "de")).toBe("12.480");
    expect(formatInteger(12480, "en")).toBe("12,480");
    expect(formatInteger(-1200, "en")).toBe("−1,200");
    expect(formatInteger(-0.2, "de")).toBe("0");
    expect(formatInteger(null, "en")).toBe("—");
    expect(formatInteger(1000, "invalid-locale-@@@")).toBe("1,000");
    expect(formatPercent(85.2, 1, "en")).toBe("85.2%");
    expect(formatPercent(85.2, 1, "de")).toBe("85,2\u00a0%");
    expect(formatPercent(Number.NaN, 1, "en")).toBe("—");
    expect(formatAirflow(40)).toBe("40\u00a0m³/h");
    expect(formatAirflow(10, true)).toBe("+10\u00a0m³/h");
    expect(formatAirflow(-5, true)).toBe("−5\u00a0m³/h");
    expect(formatAirflow(null)).toBe("—");
    expect(formatTemperature(20, 1, "en", "°C")).toBe("20.0\u00a0°C");
    expect(formatTemperature(20, 1, "en", "°F")).toBe("68.0\u00a0°F");
    expect(formatTemperature(20, 2, "de", "K")).toBe("293,15\u00a0K");
    expect(formatTemperature(null, 1, "en", "°F")).toBe("—");
    expect(formatSignedTemperatureDelta(10, 1, "en", "°F")).toBe("+18.0\u00a0°F");
    expect(formatSignedTemperatureDelta(-2.5, 1, "de", "°C")).toBe("−2,5\u00a0°C");
    expect(formatSignedTemperatureDelta(Number.NaN, 1, "en", "°C")).toBe("—");
    const imperialHass = makeMockHass({
      config: { unit_system: { temperature: "°F" } },
      states: { "sensor.kelvin": { state: "295", attributes: { unit_of_measurement: "K" } } },
    });
    expect(resolveTemperatureUnit(imperialHass, "sensor.missing")).toBe("°F");
    expect(resolveTemperatureUnit(imperialHass, "sensor.kelvin")).toBe("K");
    expect(resolveTemperatureUnit(undefined)).toBe("°C");
    expect(formatDashSep("de")).toBe(" – ");
    expect(formatDashSep("en")).toBe(" — ");
    const ts = Date.parse("2026-12-22T15:30:00Z");
    expect(formatDateTime(ts, { hour: "2-digit", minute: "2-digit" }, "en")).toMatch(/\d{2}:\d{2}/);
    expect(formatDateTime(new Date(ts), { hour: "2-digit", minute: "2-digit" }, "de")).toMatch(
      /\d{2}:\d{2}/,
    );
    expect(formatDateTime(Number.NaN, { hour: "2-digit" }, "en")).toBe("—");
    expect(formatDateTime(ts, { year: "numeric" }, "invalid-locale-@@@")).toContain("2026");
  });

  it("handles locale, numeric, temperature, and date formatting edge cases safely", () => {
    // isGermanLang & resolveIntlLocale BCP-47 normalization
    expect(isGermanLang(null)).toBe(false);
    expect(isGermanLang(undefined)).toBe(false);
    expect(isGermanLang("   ")).toBe(false);
    expect(isGermanLang("  DE_CH_1996 ")).toBe(true);
    expect(isGermanLang("deu")).toBe(false);
    expect(isGermanLang("en-DE")).toBe(false);
    expect(resolveIntlLocale(null)).toBe("en-GB");
    expect(resolveIntlLocale("   ")).toBe("en-GB");
    expect(resolveIntlLocale("DE")).toBe("de-DE");
    expect(resolveIntlLocale("de-de")).toBe("de-DE");
    expect(resolveIntlLocale("DE_at")).toBe("de-AT");
    expect(resolveIntlLocale("de_Latn_DE")).toBe("de-Latn-DE");
    expect(resolveIntlLocale("de_DE_1996")).toBe("de-DE-1996");
    expect(resolveIntlLocale("zh_hans_cn")).toBe("zh-Hans-CN");
    expect(resolveIntlLocale("EN")).toBe("en-GB");
    expect(resolveIntlLocale("en_us")).toBe("en-US");
    expect(resolveIntlLocale("de-")).toBe("de-DE");
    expect(resolveIntlLocale("de-@@@")).toBe("de-DE");
    expect(resolveIntlLocale("invalid-locale-@@@")).toBe("en-GB");

    // detectLang trims and skips whitespace-only tags across every fallback tier
    expect(detectLang(makeMockHass({ language: " de-AT " }), "   ")).toBe("de-AT");
    expect(
      detectLang(
        makeMockHass({
          locale: { language: "   " },
          language: " de-CH ",
        }),
      ),
    ).toBe("de-CH");
    const shell = document.createElement("home-assistant") as HomeAssistantShellEl;
    const navSpy = vi.spyOn(navigator, "language", "get");
    shell.hass = { locale: { language: "   " }, language: " de-AT " };
    document.body.appendChild(shell);
    expect(detectLang(undefined, undefined, undefined, { includeBrowser: true })).toBe("de-AT");
    shell.hass = { locale: { language: "  de-DE  " }, language: "en" };
    expect(detectLang(undefined, undefined, undefined, { includeBrowser: true })).toBe("de-DE");
    shell.hass = { locale: { language: "  " }, language: "  " };
    document.documentElement.lang = "  de-CH  ";
    expect(detectLang(undefined, undefined, undefined, { includeBrowser: true })).toBe("de-CH");
    document.documentElement.lang = "   ";
    navSpy.mockReturnValue("  fr-FR  ");
    expect(detectLang(undefined, undefined, "de", { includeBrowser: true })).toBe("fr-FR");
    navSpy.mockReturnValue("   ");
    expect(detectLang(undefined, undefined, "  de  ", { includeBrowser: true })).toBe("de");
    expect(detectLang(undefined, undefined, "   ", { includeBrowser: true })).toBe("en");

    // SSR fallback when browser globals (`document` / `navigator`) are unavailable
    try {
      vi.stubGlobal("document", undefined);
      navSpy.mockReturnValue("  de-AT  ");
      expect(detectLang(undefined, undefined, "en", { includeBrowser: true })).toBe("de-AT");
      vi.stubGlobal("navigator", undefined);
      expect(detectLang(undefined, undefined, "de", { includeBrowser: true })).toBe("de");
      expect(detectLang(undefined, undefined, undefined, { includeBrowser: true })).toBe("en");
    } finally {
      vi.unstubAllGlobals();
    }

    // Numeric edge cases: -0, negative/non-integer/out-of-range decimals, null/undefined
    expect(formatDecimal(-0, 1, "en")).toBe("0.0");
    expect(formatDecimal(-0.04, 0, "de")).toBe("0");
    expect(formatDecimal(12.345, -2, "en")).toBe("12");
    expect(formatDecimal(12.345, 1.9, "en")).toBe("12.3");
    expect(formatDecimal(12.345, Number.NaN, "en")).toBe("12");
    expect(formatDecimal(12.345, Number.POSITIVE_INFINITY, "en")).toBe("12");
    expect(formatDecimal(1.5, 200, "en")).toBe(`1.5${"0".repeat(99)}`);
    expect(formatDecimal(null, 1, "en")).toBe("—");
    expect(formatDecimal(undefined, 1, "de")).toBe("—");
    expect(formatDecimal(Number.POSITIVE_INFINITY, 1, "en")).toBe("—");
    expect(formatSignedDecimal(0.04, 1, "en")).toBe("0.0");
    expect(formatSignedDecimal(-0, 1, "de")).toBe("0,0");
    expect(formatSignedDecimal(null, 1, "en")).toBe("—");
    expect(formatSignedDecimal(undefined, 1, "de")).toBe("—");
    expect(formatPercent(-0.04, 1, "de")).toBe("0,0\u00a0%");
    expect(formatPercent(-2.5, 1, "de")).toBe("−2,5\u00a0%");
    expect(formatPercent(-2.5, 1, "en")).toBe("−2.5%");
    expect(formatPercent(null, 1, "en")).toBe("—");
    expect(formatPercent(undefined, 1, "de")).toBe("—");
    expect(formatInteger(-1200, "he-IL")).toContain("−");
    expect(formatInteger(-1200, "he-IL")).not.toContain("-");
    expect(formatInteger(undefined, "en")).toBe("—");
    expect(formatInteger(Number.POSITIVE_INFINITY, "de")).toBe("—");
    expect(formatAirflow(-0.4, true)).toBe("0\u00a0m³/h");
    expect(formatAirflow(0.4, true)).toBe("0\u00a0m³/h");
    expect(formatAirflow(0, true)).toBe("0\u00a0m³/h");
    expect(formatAirflow(undefined)).toBe("—");
    expect(formatAirflow(Number.NEGATIVE_INFINITY)).toBe("—");

    // Temperature unit normalization & non-finite / overflow guards
    const mixedHass = makeMockHass({
      config: { unit_system: { temperature: " f " } },
      states: {
        "sensor.non_temp": { state: "50", attributes: { unit_of_measurement: "%" } },
        "sensor.kelvin_lower": { state: "295", attributes: { unit_of_measurement: " k " } },
        "sensor.unicode_c": { state: "20", attributes: { unit_of_measurement: "℃" } },
      },
    });
    expect(resolveTemperatureUnit(mixedHass, "sensor.non_temp")).toBe("°F");
    expect(resolveTemperatureUnit(mixedHass, "sensor.kelvin_lower")).toBe("K");
    expect(resolveTemperatureUnit(mixedHass, "sensor.unicode_c")).toBe("°C");
    expect(convertTemperature(20, "F")).toBe(68);
    expect(convertTemperature(20, "℉")).toBe(68);
    expect(convertTemperature(0, "k")).toBe(273.15);
    expect(convertTemperature(20, "C")).toBe(20);
    expect(convertTemperature(20, "bogus")).toBe(20);
    expect(convertTemperature(20, null)).toBe(20);
    expect(Number.isNaN(convertTemperature(Number.NaN, "°F"))).toBe(true);
    expect(convertTemperature(Number.POSITIVE_INFINITY, "°F")).toBe(Number.POSITIVE_INFINITY);
    expect(formatTemperature(20, 1, "en", "F")).toBe("68.0\u00a0°F");
    expect(formatTemperature(20, 1, "en", "℉")).toBe("68.0\u00a0°F");
    expect(formatTemperature(20, 2, "de", "k")).toBe("293,15\u00a0K");
    expect(formatTemperature(20, 1, "en", "bogus")).toBe("20.0\u00a0°C");
    expect(formatTemperature(Number.MAX_VALUE, 1, "en", "°F")).toBe("—");
    expect(formatSignedTemperatureDelta(10, 1, "en", "f")).toBe("+18.0\u00a0°F");
    expect(formatSignedTemperatureDelta(2.5, 1, "de", "K")).toBe("+2,5\u00a0K");
    expect(formatSignedTemperatureDelta(-0.04, 1, "en", "°C")).toBe("0.0\u00a0°C");
    expect(formatSignedTemperatureDelta(1.5, 1, "en", "bogus")).toBe("+1.5\u00a0°C");
    expect(formatSignedTemperatureDelta(Number.MAX_VALUE, 1, "en", "°F")).toBe("—");
    expect(formatSignedTemperatureDelta(null, 1, "en", "°C")).toBe("—");

    // formatDateTime range guards, cache-key order invariance, fallback & cache eviction
    const ts = Date.parse("2026-12-22T15:30:00Z");
    expect(formatDateTime(null, { year: "numeric" }, "en")).toBe("—");
    expect(formatDateTime(undefined, { year: "numeric" }, "en")).toBe("—");
    expect(formatDateTime(new Date(Number.NaN), { year: "numeric" }, "en")).toBe("—");
    expect(formatDateTime(8_640_000_000_000_001, { year: "numeric" }, "en")).toBe("—");
    expect(formatDateTime(-8_640_000_000_000_001, { year: "numeric" }, "en")).toBe("—");
    expect(formatDateTime(Number.MAX_SAFE_INTEGER, { year: "numeric" }, "en")).toBe("—");
    expect(formatDateTime(8_640_000_000_000_000, { year: "numeric" }, "en")).toContain("275760");
    expect(formatDateTime(ts, { timeZone: "Invalid/Zone" }, "de")).toContain("2026");
    expect(formatDateTime(ts, { dateStyle: "short", hour: "2-digit" }, "fr-FR")).toContain("2026");

    const dtfSpy = vi.spyOn(Intl, "DateTimeFormat");
    const a = formatDateTime(
      ts,
      { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC" },
      "en",
    );
    const b = formatDateTime(
      ts,
      {
        timeZone: "UTC",
        second: "2-digit",
        minute: "2-digit",
        hour: "2-digit",
        weekday: undefined,
      },
      "en-GB",
    );
    expect(a).toBe("15:30:00");
    expect(b).toBe("15:30:00");
    expect(dtfSpy).toHaveBeenCalledTimes(1);

    // Exercise bounded FIFO cache eviction (> 64 distinct locale keys)
    for (let i = 0; i < 70; i += 1) {
      expect(formatInteger(1000, `en-US-x-c${i}`)).toBe("1,000");
    }
  });

  it("resolves card languages, i18n labels, navigation paths, and HA services", async () => {
    const callService = mockCallService();
    const hass = makeMockHass({
      language: undefined,
      locale: { language: "de-DE" },
      callService,
    });
    expect(resolveCardLang(hass)).toBe("de-DE");
    expect(resolveCardLang(hass, "en")).toBe("en");
    expect(tCard(COMMON_UI_I18N, "de", "retry")).toBe("Erneut versuchen");
    expect(tCard(COMMON_UI_I18N, "fr", "retry")).toBe("Retry");
    expect(resolveCardLabels(COMMON_UI_I18N, "en").retry).toBe("Retry");
    expect(resolveCardLabels(COMMON_UI_I18N, "de").cancel).toBe("Abbrechen");

    const target = new EventTarget();
    const moreInfo = captureEvents<{ entityId: string }>(target, "hass-more-info");
    dispatchMoreInfo(target, "");
    expect(moreInfo.events).toEqual([]);
    dispatchMoreInfo(target, "fan.meltem_living_supply");
    expect(moreInfo.events).toEqual([{ entityId: "fan.meltem_living_supply" }]);

    expect(resolveNavigationPath("/meltem-ventilation/overview", "room-slave-2")).toBe(
      "/meltem-ventilation/room-slave-2",
    );
    expect(resolveNavigationPath("/meltem-ventilation", "room-slave-2")).toBe(
      "/meltem-ventilation/room-slave-2",
    );
    expect(resolveNavigationPath("", "room-slave-2")).toBe("/room-slave-2");
    expect(resolveNavigationPath("/a/b", "/abs/path")).toBe("/abs/path");
    expect(resolveNavigationPath("/a/b", "  ")).toBe("/a/b");
    expect(resolveNavigationPath("/a/b", "///abs/path")).toBe("/a/b");

    const nav = captureEvents<{ replace: boolean }>(window, "location-changed");
    navigateToLovelacePath("room-slave-2");
    navigateToLovelacePath(undefined);
    expect(nav.events).toEqual([{ replace: false }]);
    expect(window.location.pathname).toBe("/room-slave-2");

    await callHaService(hass, "meltem_ventilation", "set_airflow", { supply_airflow: 40 });
    await callHaService(
      hass,
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 30 },
      { device_id: "d1" },
    );
    expect(callService).toHaveBeenCalledTimes(2);
    expect(callService).toHaveBeenNthCalledWith(1, "meltem_ventilation", "set_airflow", {
      supply_airflow: 40,
    });
    expect(callService).toHaveBeenNthCalledWith(
      2,
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 30 },
      { device_id: "d1" },
    );

    const wsOnly = makeMockHass();
    await callHaService(wsOnly, "switch", "turn_on", {}, { entity_id: "switch.x" });
    await callHaService(wsOnly, "switch", "turn_off");
    expect(wsOnly.callWS).toHaveBeenCalledTimes(2);
    expect(wsOnly.callWS).toHaveBeenNthCalledWith(1, {
      type: "call_service",
      domain: "switch",
      service: "turn_on",
      service_data: {},
      target: { entity_id: "switch.x" },
    });
    expect(wsOnly.callWS).toHaveBeenNthCalledWith(2, {
      type: "call_service",
      domain: "switch",
      service: "turn_off",
      service_data: {},
    });
    expect(resolveCardLang(makeMockHass({ language: "de" }))).toBe("de");
    expect(resolveCardLang(null)).toBe("en");
    expect(convertTemperature(20, "°C")).toBe(20);
    expect(convertTemperature(20, "°F")).toBe(68);
    expect(convertTemperature(0, "K")).toBe(273.15);
    expect(detectLang(undefined, " de ", undefined)).toBe("de");
    expect(detectLang(undefined, undefined, "de")).toBe("de");
    document.documentElement.lang = "de-AT";
    expect(detectLang(undefined, undefined, undefined, { includeBrowser: true })).toBe("de-AT");
    const shell = document.createElement("home-assistant") as HomeAssistantShellEl;
    shell.hass = { language: "de-CH" };
    document.body.appendChild(shell);
    expect(detectLang(undefined, undefined, undefined, { includeBrowser: true })).toBe("de-CH");
    shell.remove();
    document.documentElement.lang = "";
    expect(detectLang(undefined, undefined, undefined, { includeBrowser: true })).toBe(
      navigator.language,
    );

    // settle() resolves cleanly even when fake timers are active.
    vi.useFakeTimers();
    await settle({ updateComplete: Promise.resolve(true) });
  });

  it("covers shared domain, navigation, focus, and sequential Modbus write helpers", async () => {
    expect(normalizeTargetRef("  slave_2  ")).toBe("slave_2");
    expect(normalizeTargetRef("   ")).toBeUndefined();
    expect(normalizeTargetRef(4)).toBe("4");
    expect(normalizeTargetRef(Number.NaN)).toBeUndefined();
    expect(normalizeTargetRef(null)).toBeUndefined();
    expect(isTerminalWriteIssue("failed")).toBe(true);
    expect(isTerminalWriteIssue("mismatch")).toBe(true);
    expect(isTerminalWriteIssue("unconfirmed")).toBe(true);
    expect(isTerminalWriteIssue("pending")).toBe(false);
    expect(isTerminalWriteIssue(null)).toBe(false);
    expect(co2ChipTone(null)).toBe("neutral");
    expect(co2ChipTone(650)).toBe("ok");
    expect(co2ChipTone(800)).toBe("warn");
    expect(co2ChipTone(1250)).toBe("error");

    const common = COMMON_UI_I18N.en;
    expect(computeWriteStatusBadge("confirmed", null, common)).toBeNull();
    expect(
      computeWriteStatusBadge("confirmed", null, common, { showConfirmed: true }),
    ).toMatchObject({ status: "confirmed", tone: "ok" });
    expect(computeWriteStatusBadge("pending", "ignored", common)).toMatchObject({
      status: "pending",
      tone: "info",
      detail: null,
    });
    expect(computeWriteStatusBadge("mismatch", "got 30", common)).toMatchObject({
      status: "mismatch",
      tone: "warn",
      detail: "got 30",
    });
    expect(computeWriteStatusBadge("unconfirmed", "timeout", common)).toMatchObject({
      status: "unconfirmed",
      tone: "warn",
    });
    expect(computeWriteStatusBadge("unverifiable", "intensive", common)).toMatchObject({
      status: "unverifiable",
      tone: "info",
    });
    expect(computeWriteStatusBadge("failed", "bus err", common)).toMatchObject({
      status: "failed",
      tone: "error",
    });
    expect(computeWriteStatusBadge(null, null, common, { levelSource: "pending" })).toMatchObject({
      status: "pending",
      tone: "info",
    });
    expect(computeWriteStatusBadge("superseded", null, common)).toBeNull();

    expect(formatDehumTooltip(true, 6.2, 9.4, "en")).toContain("6.2 g/m³");
    expect(formatDehumTooltip(false, null, 8.1, "de")).toContain("8,1");
    expect(formatDehumTooltip(true, 5.0, 8.0, "en", "S={supply} E={extract}")).toBe("S=5.0 E=8.0");
    expect(buildEntityWatchKey(undefined, ["sensor.a"])).toBe("");
    expect(
      buildEntityWatchKey(
        {
          "sensor.b": { state: "20", last_updated: "t1" },
          "sensor.a": { state: "10" },
        },
        ["sensor.b", null, undefined, "sensor.a", "sensor.b", "sensor.missing"],
      ),
    ).toBe("sensor.a:10:|sensor.b:20:t1|sensor.missing::");

    expect(canNavigateRoom(null, true)).toBe(false);
    expect(canNavigateRoom("room-2", false)).toBe(false);
    expect(canNavigateRoom("room-2", true)).toBe(true);
    expect(canNavigateRoom("/lovelace/room-2", false)).toBe(true);
    expect(resolveRoomHref("/abs/view")).toBe("/abs/view");

    const nav = captureEvents<{ replace: boolean }>(window, "location-changed");
    handleSpaLinkClick(new MouseEvent("click", { button: 0 }), null);
    const ctrlClick = new MouseEvent("click", { button: 0, ctrlKey: true, cancelable: true });
    handleSpaLinkClick(ctrlClick, "/x");
    expect(ctrlClick.defaultPrevented).toBe(false);
    const primaryClick = new MouseEvent("click", { button: 0, cancelable: true });
    handleSpaLinkClick(primaryClick, "/x");
    expect(primaryClick.defaultPrevented).toBe(true);
    expect(nav.events).toEqual([{ replace: false }]);
    expect(window.location.pathname).toBe("/x");

    const hostEl = Object.assign(document.createElement("div"), {
      updateComplete: Promise.resolve(true),
    });
    const sr = hostEl.attachShadow({ mode: "open" });
    const btn = document.createElement("button");
    btn.className = "target-btn";
    sr.appendChild(btn);
    const focusSpy = vi.spyOn(btn, "focus");
    document.body.appendChild(hostEl);
    focusShadowElement(hostEl, [".missing", ".target-btn"]);
    await Promise.resolve();
    expect(focusSpy).toHaveBeenCalledOnce();
    hostEl.remove();
    focusShadowElement(hostEl, ".target-btn");
    await Promise.resolve();
    expect(focusSpy).toHaveBeenCalledOnce();

    const order: string[] = [];
    const okRes = await runSequentialUnitWrites(
      [
        {
          unitName: "Living",
          run: async () => {
            order.push("Living");
          },
        },
        {
          unitName: "Bath",
          run: async () => {
            order.push("Bath");
          },
        },
      ],
      "en",
      () => true,
    );
    expect(okRes).toEqual({ ok: true, updated: ["Living", "Bath"], aborted: false });
    expect(order).toEqual(["Living", "Bath"]);

    const firstFail = await runSequentialUnitWrites(
      [
        {
          unitName: "Living",
          run: async () => {
            throw new Error("Timeout");
          },
        },
      ],
      "en",
      () => true,
    );
    expect(firstFail).toEqual({
      ok: false,
      updated: [],
      aborted: false,
      failedUnit: "Living",
      errorMessage: "Timeout",
    });

    const partialFail = await runSequentialUnitWrites(
      [
        { unitName: "Living", run: async () => {} },
        {
          unitName: "Bath",
          run: async () => {
            throw new Error("CRC");
          },
        },
      ],
      "en",
      () => true,
    );
    expect(partialFail.ok).toBe(false);
    expect(partialFail.updated).toEqual(["Living"]);
    expect(partialFail.failedUnit).toBe("Bath");
    expect(partialFail.errorMessage).toContain("Living");
    expect(partialFail.errorMessage).toContain("CRC");

    let active = false;
    const preAborted = await runSequentialUnitWrites(
      [{ unitName: "Living", run: async () => {} }],
      "en",
      () => active,
    );
    expect(preAborted).toEqual({ ok: false, updated: [], aborted: true });

    active = true;
    const errAborted = await runSequentialUnitWrites(
      [
        {
          unitName: "Living",
          run: async () => {
            active = false;
            throw new Error("late");
          },
        },
      ],
      "en",
      () => active,
    );
    expect(errAborted).toEqual({ ok: false, updated: [], aborted: true });
  });

  it("handles edge cases across shared domain, sensor-return, i18n, navigation, focus, and service helpers", async () => {
    // Operation mode, CO2 non-finite guards, and write badge detail normalization
    expect(isSensorControlledOperationMode("humidity_control")).toBe(true);
    expect(isSensorControlledOperationMode("co2_control")).toBe(true);
    expect(isSensorControlledOperationMode("  automatic  ")).toBe(true);
    expect(isSensorControlledOperationMode("manual")).toBe(false);
    expect(isSensorControlledOperationMode(null)).toBe(false);
    expect(isSensorControlledOperationMode(undefined)).toBe(false);

    expect(co2ChipTone(undefined)).toBe("neutral");
    expect(co2ChipTone(Number.NaN)).toBe("neutral");
    expect(co2ChipTone(Number.POSITIVE_INFINITY)).toBe("neutral");
    expect(co2ChipTone(Number.NEGATIVE_INFINITY)).toBe("neutral");
    expect(co2ChipTone(799)).toBe("ok");
    expect(co2ChipTone(1200)).toBe("warn");

    const common = COMMON_UI_I18N.en;
    expect(computeWriteStatusBadge("mismatch", "  got 30  ", common)?.detail).toBe("got 30");
    expect(computeWriteStatusBadge("mismatch", "   ", common)?.detail).toBeNull();
    expect(computeWriteStatusBadge("failed", undefined, common)?.detail).toBeNull();
    expect(
      computeWriteStatusBadge("superseded", null, common, { levelSource: "pending" }),
    ).toMatchObject({ status: "pending", tone: "info", detail: null });

    // Single-pass tCard interpolation & DIN 5008 dehumidification tooltip
    expect(
      tCard(COMMON_UI_I18N, "en", "error_partial_write", {
        unit: "Room {reason}",
        reason: "Bad {updated_units}",
        updated_units: "Bath",
      }),
    ).toBe("Room {reason} failed (Bad {updated_units}). Already updated: Bath.");
    expect(
      tCard(COMMON_UI_I18N, "de", "error_partial_write", {
        unit: "Bad",
        reason: undefined as unknown as string,
      }),
    ).toBe("Bad fehlgeschlagen ({reason}). Bereits aktualisiert: {updated_units}.");
    expect(
      formatDehumTooltip(true, 6.2, 9.4, "en", "S={supply} E={extract} P={toString} U={unknown}"),
    ).toBe("S=6.2 E=9.4 P={toString} U={unknown}");
    expect(formatDehumTooltip(true, 6.2, 9.4, "de")).toContain("6,2\u00a0g/m³");
    expect(formatDehumTooltip(false, Number.NaN, undefined, "en")).toContain("—");
    expect(formatDehumTooltip(true, 5, 8, "en", "")).toBe("");

    // buildEntityWatchKey null/empty/whitespace/prototype guards
    expect(buildEntityWatchKey(null, ["sensor.a"])).toBe("");
    expect(buildEntityWatchKey({ "sensor.a": { state: "1" } }, [null, undefined, "   "])).toBe("");
    expect(
      buildEntityWatchKey({ "sensor.a": { state: "10", last_updated: "t1" } }, [
        "  sensor.a  ",
        "toString",
      ]),
    ).toBe("sensor.a:10:t1|toString::");

    // isSensorCapableUnit, planSensorReturn, and buildSensorReturnTargets
    expect(
      isSensorCapableUnit({
        operation_mode_entity_id: "select.living_mode",
        default_sensor_mode: "automatic",
      }),
    ).toBe(true);
    expect(
      isSensorCapableUnit({
        operation_mode_entity_id: "   ",
        default_sensor_mode: "automatic",
      }),
    ).toBe(false);
    expect(
      isSensorCapableUnit({
        operation_mode_entity_id: "select.living_mode",
        default_sensor_mode: "   ",
      }),
    ).toBe(false);

    const sensorPlan = planSensorReturn(
      [
        {
          name: "Offline",
          device_id: "dev_off",
          max_airflow: 100,
          available: false,
          supply_air_flow: 40,
          extract_air_flow: 0,
          operation_mode: "manual",
          operation_mode_entity_id: "select.off_mode",
          default_sensor_mode: "automatic",
        },
        {
          name: "AlreadyAuto",
          device_id: "dev_auto",
          max_airflow: 100,
          available: true,
          supply_air_flow: 30,
          extract_air_flow: 30,
          operation_mode: "co2_control",
          operation_mode_entity_id: "select.auto_mode",
          default_sensor_mode: "automatic",
        },
        {
          name: "Living",
          device_id: null,
          max_airflow: 97,
          available: true,
          supply_air_flow: 40,
          extract_air_flow: 0,
          operation_mode: "manual",
          operation_mode_entity_id: " select.living_mode ",
          default_sensor_mode: " automatic ",
        },
        {
          name: "PlainNoDevice",
          device_id: "   ",
          max_airflow: 100,
          available: true,
          supply_air_flow: 40,
          extract_air_flow: 0,
          operation_mode: null,
          operation_mode_entity_id: null,
          default_sensor_mode: null,
        },
        {
          name: "PlainBalanced",
          device_id: "dev_bal",
          max_airflow: 100,
          available: true,
          supply_air_flow: 0,
          extract_air_flow: 0,
          operation_mode: "off",
          operation_mode_entity_id: "   ",
          default_sensor_mode: "automatic",
        },
        {
          name: "PlainUnbalancedCapped",
          device_id: " dev_bath ",
          max_airflow: 30,
          available: true,
          supply_air_flow: 0,
          extract_air_flow: 50,
          operation_mode: null,
          operation_mode_entity_id: null,
          default_sensor_mode: null,
        },
        {
          name: "PlainUnknownFallbackCap",
          device_id: "dev_guest",
          max_airflow: 0.4,
          available: true,
          supply_air_flow: null,
          extract_air_flow: 40,
          operation_mode: null,
          operation_mode_entity_id: null,
          default_sensor_mode: null,
        },
        {
          name: "PlainNonFiniteFlows",
          device_id: "dev_inf",
          max_airflow: Number.NaN,
          available: true,
          supply_air_flow: Number.POSITIVE_INFINITY,
          extract_air_flow: Number.POSITIVE_INFINITY,
          operation_mode: null,
          operation_mode_entity_id: null,
          default_sensor_mode: null,
        },
      ],
      35,
    );
    expect(sensorPlan).toEqual({
      sensorTargets: [{ entityId: "select.living_mode", unitName: "Living", option: "automatic" }],
      plainBalancedTargets: [
        { deviceId: "dev_bath", unitName: "PlainUnbalancedCapped", airflow: 30 },
        { deviceId: "dev_guest", unitName: "PlainUnknownFallbackCap", airflow: 35 },
        { deviceId: "dev_inf", unitName: "PlainNonFiniteFlows", airflow: 35 },
      ],
    });
    expect(
      planSensorReturn(
        [
          {
            name: "TinyFlow",
            device_id: "dev_tiny",
            max_airflow: 100,
            available: true,
            supply_air_flow: 40,
            extract_air_flow: 0,
            operation_mode: null,
            operation_mode_entity_id: null,
            default_sensor_mode: null,
          },
        ],
        0.4,
      ).plainBalancedTargets,
    ).toEqual([{ deviceId: "dev_tiny", unitName: "TinyFlow", airflow: 1 }]);
    expect(
      planSensorReturn(
        [
          {
            name: "BadFlow",
            device_id: "dev_bad",
            max_airflow: 100,
            available: true,
            supply_air_flow: 40,
            extract_air_flow: 0,
            operation_mode: null,
            operation_mode_entity_id: null,
            default_sensor_mode: null,
          },
        ],
        Number.NaN,
      ).plainBalancedTargets,
    ).toEqual([{ deviceId: "dev_bad", unitName: "BadFlow", airflow: 1 }]);

    const planCallService = mockCallService();
    const planHass = makeMockHass({ callService: planCallService });
    const planTargets = buildSensorReturnTargets(planHass, sensorPlan);
    const planBatch = await runSequentialUnitWrites(planTargets, "en", () => true);
    expect(planBatch.ok).toBe(true);
    expect(planCallService).toHaveBeenCalledTimes(4);
    expect(planCallService).toHaveBeenNthCalledWith(1, "select", "select_option", {
      entity_id: "select.living_mode",
      option: "automatic",
    });
    expect(planCallService).toHaveBeenNthCalledWith(
      2,
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 30, extract_airflow: 30 },
      { device_id: "dev_bath" },
    );
    expect(planCallService).toHaveBeenNthCalledWith(
      3,
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 35, extract_airflow: 35 },
      { device_id: "dev_guest" },
    );
    expect(planCallService).toHaveBeenNthCalledWith(
      4,
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 35, extract_airflow: 35 },
      { device_id: "dev_inf" },
    );

    // runSequentialUnitWrites post-last-target abort and empty inactive abort
    expect(await runSequentialUnitWrites([], "en", () => false)).toEqual({
      ok: false,
      updated: [],
      aborted: true,
    });
    let stillActive = true;
    expect(
      await runSequentialUnitWrites(
        [
          {
            unitName: "Living",
            run: async () => {
              stillActive = false;
            },
          },
        ],
        "de",
        () => stillActive,
      ),
    ).toEqual({ ok: false, updated: ["Living"], aborted: true });

    // dispatchMoreInfo whitespace, null/hostile host, Document, ownerDocument/defaultView, and SSR
    dispatchMoreInfo(null, "sensor.a");
    dispatchMoreInfo({} as EventTarget, "sensor.a");
    const blankTarget = new EventTarget();
    const blankCapture = captureEvents<{ entityId: string }>(blankTarget, "hass-more-info");
    dispatchMoreInfo(blankTarget, "   ");
    dispatchMoreInfo(blankTarget, null);
    dispatchMoreInfo(blankTarget, "  sensor.temp  ");
    expect(blankCapture.events).toEqual([{ entityId: "sensor.temp" }]);

    const docCapture = captureEvents<{ entityId: string }>(document, "hass-more-info");
    dispatchMoreInfo(document, "sensor.doc_target");
    expect(docCapture.events).toEqual([{ entityId: "sensor.doc_target" }]);

    const detachedDoc = document.implementation.createHTMLDocument("detached");
    const detachedEl = detachedDoc.createElement("div");
    const detachedCapture = captureEvents<{ entityId: string }>(detachedEl, "hass-more-info");
    dispatchMoreInfo(detachedEl, "sensor.detached");
    expect(detachedCapture.events).toEqual([{ entityId: "sensor.detached" }]);

    const makeFakeWin = <T extends Record<string, unknown>>(obj: T): T & EventTarget => {
      (obj as Record<string, unknown>).window = obj;
      return obj as unknown as T & EventTarget;
    };
    const realmEvents: Event[] = [];
    class RealmCustomEvent<T = unknown> extends CustomEvent<T> {}
    const realmWin = makeFakeWin({
      location: { pathname: "/iframe-dash/overview" },
      history: {
        pushState: vi.fn(),
        replaceState: vi.fn(),
      },
      CustomEvent: RealmCustomEvent,
      dispatchEvent: vi.fn((ev: Event) => {
        realmEvents.push(ev);
        return true;
      }),
    });
    const realmHost = {
      nodeType: 1,
      ownerDocument: { defaultView: realmWin },
      dispatchEvent: vi.fn((ev: Event) => {
        realmEvents.push(ev);
        return true;
      }),
    } as unknown as EventTarget;
    dispatchMoreInfo(realmHost, "sensor.realm");
    expect(realmEvents[0]).toBeInstanceOf(RealmCustomEvent);

    const docWrapperDispatch = vi.fn((_ev: Event) => true);
    const docWrapperHost = {
      document: { defaultView: realmWin },
      dispatchEvent: docWrapperDispatch,
    } as unknown as EventTarget;
    dispatchMoreInfo(docWrapperHost, "sensor.doc_wrapper");
    expect(docWrapperDispatch.mock.calls[0][0]).toBeInstanceOf(RealmCustomEvent);

    // Navigation security: reject javascript:, data:, vbscript:, external, //, \, and control chars
    const unsafePaths = [
      "",
      "   ",
      "javascript:alert(1)",
      "JAVASCRIPT:void(0)",
      "java\tscript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "https://evil.com/phish",
      "http://evil.com",
      "//evil.com/path",
      "///evil.com/path",
      "/\\evil.com",
      "\\evil.com",
      "room\nslave-2",
    ];
    for (const bad of unsafePaths) {
      expect(canNavigateRoom(bad, true)).toBe(false);
      expect(canNavigateRoom(bad, false)).toBe(false);
      expect(resolveNavigationPath("/meltem/overview", bad)).toBe("/meltem/overview");
    }
    expect(canNavigateRoom("  /lovelace/room-2  ", false)).toBe(true);
    expect(resolveNavigationPath("//evil.com", "  ")).toBe("/");
    expect(resolveNavigationPath("not-rooted", "  ")).toBe("/");

    const nav = captureEvents(window, "location-changed");
    for (const bad of unsafePaths) {
      navigateToLovelacePath(bad);
    }
    expect(nav.events).toHaveLength(0);

    // navigateToLovelacePath: replaceState, cross-realm host, throwing history, missing history
    navigateToLovelacePath("room-slave-2", { host: realmHost });
    expect(realmWin.history.pushState).toHaveBeenCalledWith(null, "", "/iframe-dash/room-slave-2");
    expect(realmWin.dispatchEvent).toHaveBeenCalledTimes(1);
    expect((realmEvents.at(-1) as CustomEvent).detail).toEqual({ replace: false });

    navigateToLovelacePath("/config/repairs", { host: realmWin, replace: true });
    expect(realmWin.history.replaceState).toHaveBeenCalledWith(null, "", "/config/repairs");
    expect((realmEvents.at(-1) as CustomEvent).detail).toEqual({ replace: true });

    expect(resolveRoomHref("room-slave-2", realmHost)).toBe("/iframe-dash/room-slave-2");

    const throwingWin = makeFakeWin({
      location: { pathname: "/a/b" },
      history: {
        pushState: vi.fn(() => {
          throw new Error("SecurityError");
        }),
      },
      CustomEvent,
      dispatchEvent: vi.fn(),
    });
    navigateToLovelacePath("/safe", { host: throwingWin });
    expect(throwingWin.dispatchEvent).not.toHaveBeenCalled();

    const noHistoryWin = makeFakeWin({
      location: undefined,
      history: undefined,
      CustomEvent: undefined,
      dispatchEvent: vi.fn(),
    });
    navigateToLovelacePath("room-2", { host: noHistoryWin });
    expect(noHistoryWin.dispatchEvent).toHaveBeenCalledTimes(1);

    const noDispatchWin = makeFakeWin({
      location: { pathname: "/a/b" },
      history: { pushState: vi.fn() },
      CustomEvent,
    });
    navigateToLovelacePath("/safe", { host: noDispatchWin });
    expect(noDispatchWin.history.pushState).toHaveBeenCalledWith(null, "", "/safe");

    // handleSpaLinkClick: defaultPrevented, executable scheme blocking, external ignore, host forwarding
    nav.clear();
    const prePrevented = new MouseEvent("click", { button: 0, cancelable: true });
    prePrevented.preventDefault();
    handleSpaLinkClick(prePrevented, "/x");

    const jsClick = new MouseEvent("click", { button: 0, cancelable: true });
    handleSpaLinkClick(jsClick, "java\tscript:alert(1)");
    expect(jsClick.defaultPrevented).toBe(true);

    const extClick = new MouseEvent("click", { button: 0, cancelable: true });
    handleSpaLinkClick(extClick, "https://example.com");
    expect(extClick.defaultPrevented).toBe(false);

    const midClick = new MouseEvent("click", { button: 1, cancelable: true });
    handleSpaLinkClick(midClick, "/x");
    expect(midClick.defaultPrevented).toBe(false);
    expect(nav.events).toHaveLength(0);

    const realmClick = new MouseEvent("click", { button: 0, cancelable: true });
    Object.defineProperty(realmClick, "currentTarget", { value: realmHost });
    handleSpaLinkClick(realmClick, "room-slave-3");
    expect(realmClick.defaultPrevented).toBe(true);
    expect(realmWin.history.pushState).toHaveBeenLastCalledWith(
      null,
      "",
      "/iframe-dash/room-slave-3",
    );

    // SSR guards (window and CustomEvent absent)
    vi.stubGlobal("window", undefined);
    try {
      navigateToLovelacePath("/config/repairs");
      expect(resolveRoomHref("room-2")).toBe("/room-2");
      vi.stubGlobal("CustomEvent", undefined);
      const ssrTarget = new EventTarget();
      const ssrDispatch = vi.spyOn(ssrTarget, "dispatchEvent");
      dispatchMoreInfo(ssrTarget, "sensor.ssr");
      expect(ssrDispatch).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }

    // focusShadowElement: empty selectors, null shadowRoot, invalid selector, disabled/hidden/non-focusable, rejected updateComplete
    const noShadowHost = Object.assign(document.createElement("div"), {
      updateComplete: Promise.resolve(true),
    });
    document.body.appendChild(noShadowHost);
    focusShadowElement(noShadowHost, []);
    focusShadowElement(noShadowHost, ".btn");
    await Promise.resolve();

    const complexHost = Object.assign(document.createElement("div"), {
      updateComplete: Promise.resolve(true),
    });
    const complexSr = complexHost.attachShadow({ mode: "open" });
    const disabledBtn = document.createElement("button");
    disabledBtn.className = "item";
    disabledBtn.disabled = true;
    const hiddenBtn = document.createElement("button");
    hiddenBtn.className = "item";
    hiddenBtn.hidden = true;
    const noFocusEl = document.createElement("div");
    noFocusEl.className = "item";
    Object.defineProperty(noFocusEl, "focus", { value: undefined });
    const goodBtn = document.createElement("button");
    goodBtn.className = "item";
    complexSr.append(disabledBtn, hiddenBtn, noFocusEl, goodBtn);
    const goodFocus = vi.spyOn(goodBtn, "focus");
    document.body.appendChild(complexHost);
    focusShadowElement(complexHost, ["", "[[[invalid", ".item"]);
    await Promise.resolve();
    expect(goodFocus).toHaveBeenCalledOnce();

    const rejectedHost = Object.assign(document.createElement("div"), {
      updateComplete: Promise.reject(new Error("teardown")),
    });
    focusShadowElement(rejectedHost, ".item");
    await Promise.resolve();

    // callHaService: blank domain/service, error propagation without WS retry, missing transports
    await expect(callHaService(planHass, "  ", "set_airflow")).rejects.toThrow(
      'Invalid Home Assistant service ".set_airflow"',
    );
    await expect(callHaService(planHass, "fan", "  ")).rejects.toThrow(
      'Invalid Home Assistant service "fan."',
    );
    const failingServiceHass = makeMockHass({
      callService: async () => {
        throw { code: "home_assistant_error", message: "Modbus busy" };
      },
    });
    await expect(
      callHaService(failingServiceHass, "meltem_ventilation", "set_airflow", {
        supply_airflow: 40,
      }),
    ).rejects.toEqual({ code: "home_assistant_error", message: "Modbus busy" });
    expect(failingServiceHass.callWS).not.toHaveBeenCalled();

    const noTransportHass = {} as unknown as HomeAssistant;
    await expect(callHaService(noTransportHass, "fan", "turn_on")).rejects.toThrow(
      "Unable to call Home Assistant service fan.turn_on",
    );
    await expect(callHaService(null as unknown as HomeAssistant, "fan", "turn_on")).rejects.toThrow(
      "Unable to call Home Assistant service fan.turn_on",
    );
  });

  it("unrefs Node-style timer handles safely and returns the original handle", () => {
    const unrefSpy = vi.fn(() => "ignored");
    const mockHandle = { unref: unrefSpy };
    expect(unrefTimer(mockHandle)).toBe(mockHandle);
    expect(unrefSpy).toHaveBeenCalledOnce();

    class ProtoTimer {
      unreffed = false;
      unref(): void {
        this.unreffed = true;
      }
    }
    const protoHandle = new ProtoTimer();
    expect(unrefTimer(protoHandle)).toBe(protoHandle);
    expect(protoHandle.unreffed).toBe(true);

    const timeoutId = unrefTimer(setTimeout(() => {}, 60_000));
    clearTimeout(timeoutId);
    const intervalId = unrefTimer(setInterval(() => {}, 60_000));
    clearInterval(intervalId);

    expect(unrefTimer(42)).toBe(42);
    expect(unrefTimer(null)).toBeNull();
    expect(unrefTimer(undefined)).toBeUndefined();

    const nullProto = Object.create(null) as unknown as TimerHandle;
    expect(unrefTimer(nullProto)).toBe(nullProto);

    // @ts-expect-error non-timer primitives are rejected at compile time
    expect(unrefTimer("not-a-timer")).toBe("not-a-timer");
    // @ts-expect-error objects without `unref` are rejected at compile time
    expect(unrefTimer({ foo: 1 })).toEqual({ foo: 1 });
    // @ts-expect-error non-callable `unref` is rejected at compile time
    expect(unrefTimer({ unref: 123 })).toEqual({ unref: 123 });
  });
});

describe("registry, toast, strategies & lazy wrappers", () => {
  it("registers custom cards without duplicates and resolves cardMeta", () => {
    const prevCustomCards = window.customCards;
    const card = { type: "meltem-test-card", name: "Test", description: "Desc" };
    const card2 = { type: "meltem-test-card-2", name: "Test 2", description: "Desc 2" };
    try {
      delete window.customCards;
      registerCustomCard(card);
      registerCustomCard(card);
      registerCustomCard(card2);
      expect(window.customCards).toHaveLength(2);

      // Recovers when a third-party script leaves `window.customCards` as a non-array
      // or inserts nullish / malformed entries into the shared array.
      (window as unknown as { customCards: unknown }).customCards = { broken: true };
      registerCustomCard(card);
      expect(window.customCards).toEqual([card]);

      const mixedEntries = [null, undefined, {}, card] as unknown as NonNullable<
        typeof window.customCards
      >;
      window.customCards = mixedEntries;
      registerCustomCard(card);
      registerCustomCard(card2);
      expect(window.customCards).toBe(mixedEntries);
      expect(window.customCards).toHaveLength(5);
      expect(window.customCards[4]).toBe(card2);
    } finally {
      if (prevCustomCards === undefined) {
        delete window.customCards;
      } else {
        window.customCards = prevCustomCards;
      }
    }

    const sampleMeta = {
      tagName: "meltem-test-card",
      card,
      stubConfig: () => ({}),
      cardSize: 2,
      gridOptions: { columns: "full", rows: "auto" },
    };
    expect(findCardMeta([sampleMeta], "meltem-test-card")).toBe(sampleMeta);
    expect(() => cardMeta("meltem-nonexistent")).toThrow(/Unknown Meltem card/);
    class DummyEl extends HTMLElement {}
    defineElementOnce("mv-dummy-once-test", DummyEl);
    defineElementOnce("mv-dummy-once-test", DummyEl);
    expect(customElements.get("mv-dummy-once-test")).toBe(DummyEl);

    // Handles options forwarding, concurrent registration races, genuine errors, and SSR globals.
    const defined = new Map<string, CustomElementConstructor>();
    const defineSpy = vi.fn(
      (tag: string, ctor: CustomElementConstructor, _options?: ElementDefinitionOptions) => {
        if (tag === "mv-race-tag") {
          defined.set(tag, ctor);
          throw new DOMException("already defined", "NotSupportedError");
        }
        if (tag === "mv-bad-tag") {
          throw new DOMException("invalid tag", "SyntaxError");
        }
        defined.set(tag, ctor);
      },
    );
    try {
      vi.stubGlobal("customElements", {
        get: (tag: string) => defined.get(tag),
        define: defineSpy,
      });
      defineElementOnce("mv-plain-tag", DummyEl);
      expect(defineSpy).toHaveBeenLastCalledWith("mv-plain-tag", DummyEl);
      defineElementOnce("mv-ext-tag", DummyEl, { extends: "button" });
      expect(defineSpy).toHaveBeenLastCalledWith("mv-ext-tag", DummyEl, { extends: "button" });
      expect(() => defineElementOnce("mv-race-tag", DummyEl)).not.toThrow();
      expect(defined.get("mv-race-tag")).toBe(DummyEl);
      expect(() => defineElementOnce("mv-bad-tag", DummyEl)).toThrow(/invalid tag/);

      vi.stubGlobal("customElements", undefined);
      expect(() => defineElementOnce("mv-ssr-tag", DummyEl)).not.toThrow();
      vi.stubGlobal("window", undefined);
      expect(() => registerCustomCard(card)).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows fallback toast, auto-dismisses, and respects home-assistant shell", () => {
    vi.useFakeTimers();
    const toasts = captureEvents<HassNotificationDetail>(window, "hass-notification");

    showToast("  ", { kind: "info" });
    showToast(null as unknown as string);
    expect(toasts.events).toHaveLength(0);
    expect(document.getElementById("mv-fallback-toast")).toBeNull();

    // Default options: info kind, 4000ms duration, polite status live region, WCAG color-mix accent.
    showToast("Default info");
    expect(toasts.events).toEqual([{ message: "Default info", duration: 4000 }]);
    const infoEl = document.getElementById("mv-fallback-toast");
    expect(infoEl?.textContent).toBe("Default info");
    expect(infoEl?.classList.contains("is-info")).toBe(true);
    expect(infoEl?.getAttribute("role")).toBe("status");
    expect(infoEl?.getAttribute("aria-live")).toBe("polite");
    expect(infoEl?.getAttribute("aria-atomic")).toBe("true");
    expect(infoEl?.style.getPropertyValue("border-inline-start")).toContain("color-mix");
    expect(infoEl?.style.getPropertyValue("background")).toContain("--ha-card-background");

    // Success toast auto-dismisses after durationMs.
    showToast("Saved airflow", { kind: "success", durationMs: 50 });
    expect(toasts.events.at(-1)).toEqual({ message: "Saved airflow", duration: 50 });
    const successEl = document.getElementById("mv-fallback-toast");
    expect(successEl?.textContent).toBe("Saved airflow");
    expect(successEl?.classList.contains("is-success")).toBe(true);
    expect(successEl?.getAttribute("role")).toBe("status");
    expect(successEl?.getAttribute("aria-live")).toBe("polite");
    expect(successEl?.style.getPropertyValue("border-inline-start")).toContain("--success-color");
    vi.advanceTimersByTime(60);
    expect(document.getElementById("mv-fallback-toast")).toBeNull();

    // Invalid durations fall back to 4000ms; error toast uses assertive alert role.
    const errorOpts: ToastOptions = {
      kind: "error",
      durationMs: Number.NaN,
    };
    showToast("First", { kind: "warning", durationMs: -5 });
    expect(toasts.events.at(-1)).toEqual({ message: "First", duration: 4000 });
    const warnEl = document.getElementById("mv-fallback-toast");
    expect(warnEl?.classList.contains("is-warning")).toBe(true);
    expect(warnEl?.style.getPropertyValue("border-inline-start")).toContain("--warning-color");

    showToast("Second", errorOpts);
    expect(toasts.events.at(-1)).toEqual({ message: "Second", duration: 4000 });
    const errorEl = document.getElementById("mv-fallback-toast");
    expect(errorEl?.classList.contains("is-error")).toBe(true);
    expect(errorEl?.getAttribute("role")).toBe("alert");
    expect(errorEl?.getAttribute("aria-live")).toBe("assertive");
    expect(errorEl?.getAttribute("aria-atomic")).toBe("true");
    expect(errorEl?.style.getPropertyValue("border-inline-start")).toContain("--error-color");

    dismissFallbackToast();
    expect(document.getElementById("mv-fallback-toast")).toBeNull();

    // disableFallback suppresses DOM toast while still emitting hass-notification.
    showToast("Err", { kind: "error", disableFallback: true });
    expect(toasts.events.at(-1)).toEqual({ message: "Err", duration: 4000 });
    expect(document.getElementById("mv-fallback-toast")).toBeNull();

    // Home Assistant shell suppresses fallback toast.
    const haShell = document.createElement("home-assistant");
    document.body.appendChild(haShell);
    showToast("Inside HA", { kind: "info" });
    expect(toasts.events.at(-1)).toEqual({ message: "Inside HA", duration: 4000 });
    expect(document.getElementById("mv-fallback-toast")).toBeNull();
  });

  it("prevents duplicate hass-notification dispatch across host, window, document, Shadow DOM, and ownerDocument", () => {
    const winToasts = captureEvents<HassNotificationDetail>(window, "hass-notification");

    // Connected element bubbles once to window.
    const host = document.createElement("div");
    document.body.appendChild(host);
    showToast("Connected host", { host, disableFallback: true });
    expect(winToasts.events.map((e) => e.message)).toEqual(["Connected host"]);

    // Connected ShadowRoot and inner element bubble once across shadow boundary.
    winToasts.clear();
    const sr = host.attachShadow({ mode: "open" });
    const inner = document.createElement("button");
    sr.appendChild(inner);
    showToast("Shadow child", { host: inner, disableFallback: true });
    showToast("Shadow root", { host: sr, disableFallback: true });
    expect(winToasts.events.map((e) => e.message)).toEqual(["Shadow child", "Shadow root"]);

    // Passing window or document as host never dispatches twice.
    winToasts.clear();
    showToast("Window host", { host: window, disableFallback: true });
    showToast("Document host", { host: document, disableFallback: true });
    expect(winToasts.events.map((e) => e.message)).toEqual(["Window host", "Document host"]);

    // Ancestor stopping propagation prevents duplicate fallback dispatch to window.
    winToasts.clear();
    const stopWrapper = document.createElement("div");
    const stopChild = document.createElement("div");
    stopWrapper.appendChild(stopChild);
    document.body.appendChild(stopWrapper);
    let stoppedCount = 0;
    stopWrapper.addEventListener("hass-notification", (ev) => {
      stoppedCount += 1;
      ev.stopPropagation();
    });
    showToast("Handled by shell", { host: stopChild, disableFallback: true });
    expect(stoppedCount).toBe(1);
    expect(winToasts.events).toEqual([]);

    // Disconnected element and plain EventTarget notify both host and window once each,
    // even when a listener re-entrantly triggers another toast.
    winToasts.clear();
    const disconnected = document.createElement("div");
    const disconnectedHits = captureEvents<HassNotificationDetail>(
      disconnected,
      "hass-notification",
    );
    let triggeredReentrant = false;
    disconnected.addEventListener("hass-notification", () => {
      if (!triggeredReentrant) {
        triggeredReentrant = true;
        showToast("Nested", { disableFallback: true });
      }
    });
    showToast("Detached", { host: disconnected, disableFallback: true });
    expect(disconnectedHits.events.map((e) => e.message)).toEqual(["Detached"]);
    expect(winToasts.events.map((e) => e.message)).toEqual(["Nested", "Detached"]);

    winToasts.clear();
    const customTarget = new EventTarget();
    const customHits = captureEvents<HassNotificationDetail>(customTarget, "hass-notification");
    showToast("Custom target", { host: customTarget, disableFallback: true });
    expect(customHits.events.map((e) => e.message)).toEqual(["Custom target"]);
    expect(winToasts.events.map((e) => e.message)).toEqual(["Custom target"]);

    // Secondary ownerDocument renders into its own body and delivers once to window.
    winToasts.clear();
    const subDoc = document.implementation.createHTMLDocument("sub");
    const subHost = subDoc.createElement("div");
    subDoc.body.appendChild(subHost);
    const subHits = captureEvents<HassNotificationDetail>(subDoc, "hass-notification");
    showToast("Subdoc toast", { host: subHost, durationMs: 0 });
    expect(subHits.events.map((e) => e.message)).toEqual(["Subdoc toast"]);
    expect(winToasts.events.map((e) => e.message)).toEqual(["Subdoc toast"]);
    expect(subDoc.getElementById("mv-fallback-toast")?.textContent).toBe("Subdoc toast");
    expect(document.getElementById("mv-fallback-toast")).toBeNull();
    // Escape on subDoc dismisses the subDoc toast.
    subDoc.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(subDoc.getElementById("mv-fallback-toast")).toBeNull();

    // dismissFallbackToast() cleans up an active toast mounted in a secondary ownerDocument.
    showToast("Subdoc cleanup", { host: subHost, durationMs: 0 });
    expect(subDoc.getElementById("mv-fallback-toast")).not.toBeNull();
    dismissFallbackToast();
    expect(subDoc.getElementById("mv-fallback-toast")).toBeNull();

    // Home Assistant shell in either subDoc or global document suppresses fallback toast.
    const subHa = subDoc.createElement("home-assistant");
    subDoc.body.appendChild(subHa);
    showToast("Subdoc HA", { host: subHost });
    expect(subDoc.getElementById("mv-fallback-toast")).toBeNull();
    subHa.remove();

    const globalHa = document.createElement("home-assistant");
    document.body.appendChild(globalHa);
    showToast("Global HA", { host: subHost });
    expect(subDoc.getElementById("mv-fallback-toast")).toBeNull();
    globalHa.remove();

    // Bodyless document does not throw when fallback rendering is attempted.
    subDoc.body.remove();
    expect(() => showToast("No body", { host: subHost })).not.toThrow();
  });

  it("handles sticky toast click/Escape dismissal, stale-timer races, stray cleanup, and SSR safety", () => {
    vi.useFakeTimers();

    // Sticky toast (durationMs: -0 -> 0) persists across timers and dismisses on click.
    showToast("Sticky click", { durationMs: -0 });
    vi.advanceTimersByTime(60_000);
    const stickyEl = document.getElementById("mv-fallback-toast");
    expect(stickyEl?.textContent).toBe("Sticky click");
    stickyEl?.click();
    expect(document.getElementById("mv-fallback-toast")).toBeNull();

    // Plain Escape dismisses, while non-Escape / prevented / composing / repeat / modifier chords are ignored.
    showToast("Escape guarded", { durationMs: 0 });
    const ignoredEvents: KeyboardEventInit[] = [
      { key: "Enter" },
      { key: "Escape", isComposing: true },
      { key: "Escape", repeat: true },
      { key: "Escape", altKey: true },
      { key: "Escape", ctrlKey: true },
      { key: "Escape", metaKey: true },
      { key: "Escape", shiftKey: true },
    ];
    for (const init of ignoredEvents) {
      document.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...init }));
    }
    const prevented = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    prevented.preventDefault();
    document.dispatchEvent(prevented);
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Escape guarded");

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.getElementById("mv-fallback-toast")).toBeNull();

    // Clicking a stale detached toast element does not dismiss its replacement.
    showToast("Old toast", { durationMs: 0 });
    const oldEl = document.getElementById("mv-fallback-toast");
    showToast("New toast", { durationMs: 0 });
    oldEl?.click();
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("New toast");
    dismissFallbackToast();

    // Stale timeout callback from a replaced toast cannot dismiss or clobber the active replacement.
    const scheduled: Array<() => void> = [];
    const origSetTimeout = globalThis.setTimeout;
    const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout").mockImplementation(((
      fn: TimerHandler,
      delay?: number,
    ) => {
      if (typeof fn === "function") {
        scheduled.push(() => fn());
      }
      return origSetTimeout(fn, delay);
    }) as typeof setTimeout);
    try {
      showToast("Replaced soon", { durationMs: 50 });
      showToast("Active replacement", { durationMs: 500 });
      expect(scheduled).toHaveLength(2);
      scheduled[0]();
      expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Active replacement");
      vi.advanceTimersByTime(500);
      expect(document.getElementById("mv-fallback-toast")).toBeNull();
    } finally {
      setTimeoutSpy.mockRestore();
    }

    // Stray pre-existing fallback DOM node is cleaned up by dismissFallbackToast().
    const stray = document.createElement("div");
    stray.id = "mv-fallback-toast";
    document.body.appendChild(stray);
    dismissFallbackToast();
    expect(document.getElementById("mv-fallback-toast")).toBeNull();

    // Missing CustomEvent skips event dispatch safely while still rendering fallback toast.
    try {
      vi.stubGlobal("CustomEvent", undefined);
      showToast("No CustomEvent", { durationMs: 0 });
      expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("No CustomEvent");
      dismissFallbackToast();
    } finally {
      vi.unstubAllGlobals();
    }

    // SSR environment without window/document never throws and still dispatches to EventTarget host.
    try {
      vi.stubGlobal("window", undefined);
      vi.stubGlobal("document", undefined);
      const ssrTarget = new EventTarget();
      const ssrHits = captureEvents<HassNotificationDetail>(ssrTarget, "hass-notification");
      expect(() => showToast("SSR plain")).not.toThrow();
      expect(() => showToast("SSR target", { host: ssrTarget })).not.toThrow();
      expect(ssrHits.events).toEqual([{ message: "SSR target", duration: 4000 }]);
      expect(() => dismissFallbackToast()).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("generates dashboard, view, and section strategies over WebSocket", async () => {
    expect(customElements.get("ll-strategy-dashboard-meltem-ventilation")).toBe(
      MeltemDashboardStrategy,
    );
    expect(customElements.get("ll-strategy-view-meltem-ventilation")).toBe(MeltemViewStrategy);
    expect(customElements.get("ll-strategy-section-meltem-ventilation")).toBe(
      MeltemSectionStrategy,
    );

    const callWS = mockCallWS(async (msg) =>
      Object.freeze({
        title: "Backend Title",
        icon: "mdi:air-filter",
        path: "overview",
        echo: msg,
        views: [],
      }),
    );
    const hass = makeMockHass({ language: "de", callWS });

    // Dashboard strategy: undefined/null config, trimmed overrides, entry_id, and shallow copy.
    const dashPlain = await MeltemDashboardStrategy.generate(undefined, hass);
    expect(dashPlain.title).toBe("Backend Title");
    expect(dashPlain.echo).toEqual({
      type: "meltem_ventilation/dashboard_config",
      language: "de",
    });
    const dashNull = await MeltemDashboardStrategy.generate(null, hass);
    expect(dashNull.title).toBe("Backend Title");
    expect(dashNull).not.toBe(dashPlain);

    const dash = await MeltemDashboardStrategy.generate(
      {
        title: "  Custom  ",
        entry_id: "  gw_2  ",
        ...({ unit: "ignored_on_dashboard" } as Record<string, unknown>),
      },
      hass,
    );
    expect(dash.title).toBe("Custom");
    expect(callWS).toHaveBeenLastCalledWith({
      type: "meltem_ventilation/dashboard_config",
      entry_id: "gw_2",
      language: "de",
    });

    const dashBlank = await MeltemDashboardStrategy.generate(
      { title: "   ", entry_id: "   " },
      hass,
    );
    expect(dashBlank.title).toBe("Backend Title");
    expect(callWS).toHaveBeenLastCalledWith({
      type: "meltem_ventilation/dashboard_config",
      language: "de",
    });

    // Language precedence: trimmed config.language > hass.locale.language > hass.language > omitted.
    const localeHass = makeMockHass({
      locale: { language: "  de-AT  " },
      language: "en",
      callWS,
    });
    await MeltemDashboardStrategy.generate({ language: "  fr-FR  " }, localeHass);
    expect(callWS).toHaveBeenLastCalledWith({
      type: "meltem_ventilation/dashboard_config",
      language: "fr-FR",
    });
    await MeltemDashboardStrategy.generate({ language: "   " }, localeHass);
    expect(callWS).toHaveBeenLastCalledWith({
      type: "meltem_ventilation/dashboard_config",
      language: "de-AT",
    });
    await MeltemDashboardStrategy.generate(
      { language: 42 as unknown as string },
      makeMockHass({ locale: { language: "   " }, language: "  de-CH  ", callWS }),
    );
    expect(callWS).toHaveBeenLastCalledWith({
      type: "meltem_ventilation/dashboard_config",
      language: "de-CH",
    });
    await MeltemDashboardStrategy.generate(
      undefined,
      makeMockHass({ locale: { language: "   " }, language: "   ", callWS }),
    );
    expect(callWS).toHaveBeenLastCalledWith({
      type: "meltem_ventilation/dashboard_config",
    });

    // View strategy: default/blank view fallback, unit normalization, trimmed overrides, shallow copy.
    const viewDefault = await MeltemViewStrategy.generate(
      undefined,
      makeMockHass({ language: undefined, callWS }),
    );
    expect(viewDefault.title).toBe("Backend Title");
    expect(callWS).toHaveBeenLastCalledWith({
      type: "meltem_ventilation/dashboard_config",
      view: "overview",
    });
    await MeltemViewStrategy.generate(null, hass);
    expect(callWS).toHaveBeenLastCalledWith({
      type: "meltem_ventilation/dashboard_config",
      view: "overview",
      language: "de",
    });
    const viewBlank = await MeltemViewStrategy.generate(
      { view: "   ", unit: "   ", title: "   ", icon: "  ", path: "  " },
      hass,
    );
    expect(viewBlank.title).toBe("Backend Title");
    expect(viewBlank.icon).toBe("mdi:air-filter");
    expect(viewBlank.path).toBe("overview");
    expect(callWS).toHaveBeenLastCalledWith({
      type: "meltem_ventilation/dashboard_config",
      view: "overview",
      language: "de",
    });

    const view = await MeltemViewStrategy.generate(
      {
        view: "  room  ",
        unit: "  slave_2  ",
        entry_id: "  gw_1 ",
        title: "  Wohnzimmer  ",
        icon: "  mdi:fan  ",
        path: "  living  ",
      },
      hass,
    );
    expect(view.title).toBe("Wohnzimmer");
    expect(view.icon).toBe("mdi:fan");
    expect(view.path).toBe("living");
    expect(callWS).toHaveBeenLastCalledWith({
      type: "meltem_ventilation/dashboard_config",
      view: "room",
      unit: "slave_2",
      entry_id: "gw_1",
      language: "de",
    });

    await MeltemViewStrategy.generate({ view: "room", unit: 2 }, hass);
    expect(callWS).toHaveBeenLastCalledWith({
      type: "meltem_ventilation/dashboard_config",
      view: "room",
      unit: "2",
      language: "de",
    });
    await MeltemViewStrategy.generate({ view: "room", unit: Number.NaN }, hass);
    expect(callWS).toHaveBeenLastCalledWith({
      type: "meltem_ventilation/dashboard_config",
      view: "room",
      language: "de",
    });

    // Section strategy: default/blank section fallback, unit, entry_id, and column_span guards.
    const sec = await MeltemSectionStrategy.generate(
      { section: "  room  ", unit: "  slave_2  ", entry_id: "gw_2", column_span: 2 },
      hass,
    );
    expect(sec.column_span).toBe(2);
    expect(callWS).toHaveBeenLastCalledWith({
      type: "meltem_ventilation/dashboard_config",
      section: "room",
      unit: "slave_2",
      entry_id: "gw_2",
      language: "de",
    });
    const secOne = await MeltemSectionStrategy.generate({ section: "   ", column_span: 1 }, hass);
    expect(secOne.column_span).toBe(1);
    expect(callWS).toHaveBeenLastCalledWith({
      type: "meltem_ventilation/dashboard_config",
      section: "house",
      language: "de",
    });
    for (const invalidSpan of [
      0,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
      "2" as unknown as number,
    ]) {
      const res = await MeltemSectionStrategy.generate({ column_span: invalidSpan }, hass);
      expect(res.column_span).toBeUndefined();
    }
    const secNull = await MeltemSectionStrategy.generate(null, hass);
    expect(secNull.column_span).toBeUndefined();

    // Error handling: missing hass/callWS, rejecting callWS, and malformed WS payloads.
    await expect(
      MeltemDashboardStrategy.generate(undefined, null as unknown as HomeAssistant),
    ).rejects.toThrow(/callWS/);
    await expect(
      MeltemViewStrategy.generate(undefined, {} as unknown as HomeAssistant),
    ).rejects.toThrow(/callWS/);
    const wsError = new Error("WS disconnected");
    await expect(
      MeltemSectionStrategy.generate(
        undefined,
        makeMockHass({
          callWS: mockCallWS(async () => {
            throw wsError;
          }),
        }),
      ),
    ).rejects.toBe(wsError);
    for (const badPayload of [null, "not-an-object", ["unexpected"]]) {
      await expect(
        MeltemDashboardStrategy.generate(
          undefined,
          makeMockHass({ callWS: mockCallWS(async () => badPayload) }),
        ),
      ).rejects.toThrow(/Invalid response/);
    }
  });

  it("verifies static metadata, config forms (EN/DE), and default sizes across all 9 cards", () => {
    registerAllLazyCards();
    expect(customElements.get("meltem-health-maintenance-card")).toBeUndefined();

    const specs: Array<{
      tag: string;
      directClass: DirectCardCtor;
      unitScoped?: boolean;
      stubMatch: Record<string, unknown>;
      defaultSize: number;
      enLabel: [string, string];
      deLabel: [string, string];
    }> = [
      {
        tag: "meltem-room-card",
        directClass: MeltemRoomCard,
        unitScoped: true,
        stubMatch: { type: "custom:meltem-room-card", kpi_mode: "all", show_profile_badge: true },
        defaultSize: 4,
        enLabel: ["layout", "Card layout"],
        deLabel: ["layout", "Kartenlayout"],
      },
      {
        tag: "meltem-house-control-card",
        directClass: MeltemHouseControlCard,
        stubMatch: { type: "custom:meltem-house-control-card" },
        defaultSize: 3,
        enLabel: ["show_header", "Show card header"],
        deLabel: ["show_header", "Kartenkopf anzeigen"],
      },
      {
        tag: "meltem-cross-ventilation-card",
        directClass: MeltemCrossVentilationCard,
        stubMatch: { type: "custom:meltem-cross-ventilation-card" },
        defaultSize: 5,
        enLabel: ["default_airflow", "m³/h"],
        deLabel: ["default_balance_airflow", "ausgleichen"],
      },
      {
        tag: "meltem-heat-recovery-card",
        directClass: MeltemHeatRecoveryCard,
        unitScoped: true,
        stubMatch: { type: "custom:meltem-heat-recovery-card", show_unit_badge: true },
        defaultSize: 4,
        enLabel: ["show_unit_badge", "unit name"],
        deLabel: ["show_unit_badge", "Gerätenamen"],
      },
      {
        tag: "meltem-climate-chart-card",
        directClass: MeltemClimateChartCard,
        unitScoped: true,
        stubMatch: {
          type: "custom:meltem-climate-chart-card",
          scope: "room",
          default_metric: "airflow",
          default_range: "24h",
          show_profile_badge: true,
        },
        defaultSize: 4,
        enLabel: ["scope", "Chart scope"],
        deLabel: ["scope", "Diagrammbereich"],
      },
      {
        tag: "meltem-climate-matrix-card",
        directClass: MeltemClimateMatrixCard,
        stubMatch: { type: "custom:meltem-climate-matrix-card", show_header: true },
        defaultSize: 3,
        enLabel: ["room_navigation_enabled", "room view"],
        deLabel: ["room_navigation_enabled", "Links zu Raumansichten"],
      },
      {
        tag: "meltem-unit-settings-card",
        directClass: MeltemUnitSettingsCard,
        unitScoped: true,
        stubMatch: {
          type: "custom:meltem-unit-settings-card",
          show_unit_badge: true,
          show_profile_badge: true,
        },
        defaultSize: 3,
        enLabel: ["unit", "Ventilation unit"],
        deLabel: ["default_expand_curves", "Regelkurven"],
      },
      {
        tag: "meltem-filter-maintenance-card",
        directClass: MeltemFilterMaintenanceCard,
        stubMatch: { type: "custom:meltem-filter-maintenance-card", show_header: true },
        defaultSize: 3,
        enLabel: ["room_navigation_enabled", "room view"],
        deLabel: ["room_navigation_enabled", "Links zu Raumansichten"],
      },
      {
        tag: "meltem-system-health-card",
        directClass: MeltemSystemHealthCard,
        stubMatch: {
          type: "custom:meltem-system-health-card",
          show_header: true,
          show_support_links: true,
        },
        defaultSize: 5,
        enLabel: ["default_expand_diagnostics", "cumulative"],
        deLabel: ["default_expand_diagnostics", "Diagnosezähler"],
      },
    ];

    const expectedDeviceSelector = {
      device: {
        filter: { integration: "meltem_ventilation" },
        entity: { integration: "meltem_ventilation", domain: "fan" },
      },
    };

    for (const spec of specs) {
      const lazyCtor = customElements.get(spec.tag) as LazyCardConstructor | undefined;
      expect(lazyCtor, `missing lazy registration for ${spec.tag}`).toBeDefined();
      if (!lazyCtor) continue;

      // Verify both lazy wrapper and direct class expose matching static metadata.
      for (const ctor of [lazyCtor, spec.directClass] as const) {
        expect(ctor.getStubConfig()).toMatchObject(spec.stubMatch);
        document.documentElement.lang = "en";
        const enForm = requireCardConfigForm(ctor.getConfigForm?.(), spec.tag);
        if (spec.unitScoped) {
          expect(enForm.schema.find((f) => f.name === "unit")?.selector).toEqual(
            expectedDeviceSelector,
          );
        }
        expect(enForm.computeLabel({ name: spec.enLabel[0] })).toContain(spec.enLabel[1]);
        document.documentElement.lang = "de";
        const deForm = requireCardConfigForm(ctor.getConfigForm?.(), spec.tag);
        expect(deForm.computeLabel({ name: spec.deLabel[0] })).toContain(spec.deLabel[1]);
      }

      // Verify default getCardSize & getGridOptions on both lazy shell and direct class instance.
      const lazyEl = document.createElement(spec.tag) as SizedLazyElement;
      lazyEl.setConfig({ show_header: true });
      expect(lazyEl.getCardSize()).toBe(spec.defaultSize);
      expect(lazyEl.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

      const directTag = `mv-meta-${spec.tag}`;
      defineElementOnce(directTag, spec.directClass);
      const directEl = document.createElement(directTag) as InstanceType<DirectCardCtor>;
      expect(directEl.getCardSize()).toBe(spec.defaultSize);
      expect(directEl.getGridOptions()).toEqual({ columns: "full", rows: "auto" });
    }

    // Card-specific config form details (select options, unknown key fallback, HA shell locale override).
    const roomCtor = customElements.get("meltem-room-card") as LazyCardConstructor;
    const chartCtor = customElements.get("meltem-climate-chart-card") as LazyCardConstructor;
    document.documentElement.lang = "en";
    expect(cardMeta("meltem-room-card").card.name).toBe("Meltem Room Ventilation");
    expect(cardMeta("meltem-room-card").card.description).toContain("metrics");
    document.documentElement.lang = "de";
    expect(cardMeta("meltem-room-card").card.name).toBe("Meltem Raumlüftung");
    expect(cardMeta("meltem-room-card").card.description).toContain("Luftstromsteuerung");
    document.documentElement.lang = "en";
    const roomFormEn = requireCardConfigForm(roomCtor.getConfigForm?.(), "meltem-room-card");
    const chartFormEn = requireCardConfigForm(
      chartCtor.getConfigForm?.(),
      "meltem-climate-chart-card",
    );
    expect(getSelectOptions(roomFormEn, "layout")).toEqual([
      { value: "full", label: "Full" },
      { value: "compact", label: "Compact" },
      { value: "tile", label: "Tile" },
    ]);
    expect(
      getSelectOptions(chartFormEn, "default_metric")?.some((o) => o.value === "thermal"),
    ).toBe(true);
    expect(roomFormEn.computeLabel({ name: "unknown_key" })).toBe("unknown_key");

    const haShell = document.createElement("home-assistant") as HomeAssistantShellEl;
    haShell.hass = { locale: { language: "de-DE" } };
    document.body.appendChild(haShell);
    const roomFormShellDe = requireCardConfigForm(roomCtor.getConfigForm?.(), "meltem-room-card");
    expect(roomFormShellDe.computeLabel({ name: "layout" })).toBe("Kartenlayout");
    expect(getSelectOptions(roomFormShellDe, "layout")).toEqual([
      { value: "full", label: "Vollständig" },
      { value: "compact", label: "Kompakt" },
      { value: "tile", label: "Kachel" },
    ]);

    // Pre-hydration dynamic getCardSize & getGridOptions parity on lazy wrappers.
    const roomLazy = document.createElement("meltem-room-card") as SizedLazyElement;
    roomLazy.setConfig({ unit: "slave_2", layout: "full" });
    expect(roomLazy.getCardSize()).toBe(4);
    expect(roomLazy.getGridOptions()).toEqual({ columns: "full", rows: "auto" });
    roomLazy.setConfig({ unit: "slave_2", layout: "compact" });
    expect(roomLazy.getCardSize()).toBe(3);
    roomLazy.setConfig({ unit: "slave_2", layout: "tile" });
    expect(roomLazy.getCardSize()).toBe(2);
    expect(roomLazy.getGridOptions()).toEqual({ columns: 6, min_columns: 6, rows: "auto" });

    const settingsLazy = document.createElement("meltem-unit-settings-card") as SizedLazyElement;
    settingsLazy.setConfig({ unit: "slave_2" });
    expect(settingsLazy.getCardSize()).toBe(3);
    settingsLazy.setConfig({ unit: "slave_2", default_expand_curves: true });
    expect(settingsLazy.getCardSize()).toBe(6);
  });

  it("enforces metadata immutability, bilingual helpers, cardName resolution, and config guards", () => {
    expect(CARD_METAS).toHaveLength(9);
    expect(Object.isFrozen(CARD_METAS)).toBe(true);
    expect(new Set(CARD_METAS.map((m) => m.tagName)).size).toBe(9);

    for (const meta of CARD_METAS) {
      expect(Object.isFrozen(meta)).toBe(true);
      expect(meta.card.type).toBe(meta.tagName);
      expect(meta.card.preview).toBe(true);
      expect(meta.card.documentationURL).toContain("docs/DASHBOARD.md");
      expect(meta.stubConfig().type).toBe(`custom:${meta.tagName}`);

      // cardName resolves explicit tags, falls back to editor locale for blank/omitted lang.
      document.documentElement.lang = "en";
      const enName = meta.card.name;
      const enDesc = meta.card.description;
      expect(meta.cardName?.("en")).toBe(enName);
      expect(meta.cardName?.("fr")).toBe(enName);
      expect(meta.cardName?.()).toBe(enName);
      expect(meta.cardName?.("   ")).toBe(enName);

      document.documentElement.lang = "de";
      const deName = meta.card.name;
      const deDesc = meta.card.description;
      expect(deName).not.toBe(enName);
      expect(deDesc).not.toBe(enDesc);
      expect(meta.cardName?.("de-AT")).toBe(deName);
      expect(meta.cardName?.()).toBe(deName);
      expect(meta.cardName?.("")).toBe(deName);

      // Every configured schema field has non-raw localized EN & DE labels and prototype safety.
      document.documentElement.lang = "en";
      const enForm = requireCardConfigForm(meta.configForm?.(), meta.tagName);
      for (const field of enForm.schema) {
        const enLabel = enForm.computeLabel(field);
        expect(enLabel.length).toBeGreaterThan(0);
        expect(enLabel).not.toBe(field.name);
      }
      expect(enForm.computeLabel({ name: "toString" })).toBe("toString");
      expect(enForm.computeLabel({ name: "constructor" })).toBe("constructor");
      expect(enForm.computeHelper({ name: "toString" })).toBeUndefined();
      expect(enForm.computeHelper({ name: "show_header" })).toBeUndefined();

      document.documentElement.lang = "de";
      const deForm = requireCardConfigForm(meta.configForm?.(), meta.tagName);
      for (const field of deForm.schema) {
        const deLabel = deForm.computeLabel(field);
        expect(deLabel.length).toBeGreaterThan(0);
        expect(deLabel).not.toBe(field.name);
      }
    }

    // Bilingual computeHelper coverage (common helpers + card-specific overrides).
    const formOf = (tag: (typeof CARD_METAS)[number]["tagName"]) =>
      requireCardConfigForm(cardMeta(tag).configForm?.(), tag);
    const roomForm = formOf("meltem-room-card");
    const houseForm = formOf("meltem-house-control-card");
    const cvForm = formOf("meltem-cross-ventilation-card");
    const hrvForm = formOf("meltem-heat-recovery-card");
    const chartForm = formOf("meltem-climate-chart-card");
    const matrixForm = formOf("meltem-climate-matrix-card");
    const settingsForm = formOf("meltem-unit-settings-card");
    const healthForm = formOf("meltem-system-health-card");

    document.documentElement.lang = "en";
    expect(roomForm.computeHelper({ name: "unit" })).toContain("first configured unit");
    expect(roomForm.computeHelper({ name: "entity" })).toContain("belonging to that unit");
    expect(roomForm.computeHelper({ name: "show_profile_badge" })).toContain("Full layout");
    expect(roomForm.computeHelper({ name: "navigation_path" })).toContain("room-slave-2");
    expect(houseForm.computeHelper({ name: "cross_ventilation_path" })).toContain(
      "cross-ventilation",
    );
    expect(houseForm.computeHelper({ name: "room_navigation_enabled" })).toContain(
      "filter warnings",
    );
    expect(cvForm.computeHelper({ name: "default_balance_airflow" })).toContain(
      "uneven room groups",
    );
    expect(hrvForm.computeHelper({ name: "room_navigation_enabled" })).toContain("Show unit name");
    expect(hrvForm.computeHelper({ name: "chart_sync_enabled" })).toContain("Climate History");
    expect(chartForm.computeHelper({ name: "unit" })).toContain("Single unit");
    expect(chartForm.computeHelper({ name: "show_unit_selector" })).toContain("2+ units");
    expect(matrixForm.computeHelper({ name: "room_navigation_enabled" })).toContain(
      "standalone dashboards",
    );
    expect(settingsForm.computeHelper({ name: "default_expand_curves" })).toContain("collapsed");
    expect(healthForm.computeHelper({ name: "default_expand_diagnostics" })).toContain(
      "gateway counter entities",
    );
    expect(healthForm.computeLabel({ name: "show_support_links" })).toBe(
      "Show project support links",
    );
    expect(healthForm.computeHelper({ name: "show_support_links" })).toBe(
      "Display optional links to support Meltem Modbus development in the card footer.",
    );

    document.documentElement.lang = "de";
    expect(roomForm.computeHelper({ name: "unit" })).toContain("erste eingerichtete Gerät");
    expect(roomForm.computeHelper({ name: "show_profile_badge" })).toContain("„Vollständig“");
    expect(hrvForm.computeHelper({ name: "chart_sync_enabled" })).toContain("Klimaverlauf");
    expect(chartForm.computeHelper({ name: "unit" })).toContain("„Einzelgerät“");
    expect(matrixForm.computeHelper({ name: "room_navigation_enabled" })).toContain(
      "Entitätsdetails",
    );
    expect(settingsForm.computeHelper({ name: "default_expand_curves" })).toContain("aufgeklappt");
    expect(healthForm.computeHelper({ name: "default_expand_diagnostics" })).toContain(
      "Gateway-Zähler-Entitäten",
    );
    expect(healthForm.computeLabel({ name: "show_support_links" })).toBe(
      "Projekt-Unterstützungslinks anzeigen",
    );
    expect(healthForm.computeHelper({ name: "show_support_links" })).toBe(
      "Optionale Links zur Unterstützung der Meltem-Modbus-Entwicklung im Kartenfuß anzeigen.",
    );

    // Climate chart schema order and German select option labels (including invariant CO₂ / VOC).
    const chartFormDe = formOf("meltem-climate-chart-card");
    expect(chartFormDe.schema.map((f) => f.name)).toEqual([
      "scope",
      "unit",
      "entity",
      "default_metric",
      "default_range",
      "show_header",
      "show_unit_selector",
      "show_profile_badge",
    ]);
    expect(getSelectOptions(chartFormDe, "default_metric")).toEqual([
      { value: "airflow", label: "Luftstrom" },
      { value: "temp", label: "Temperaturen" },
      { value: "co2", label: "CO₂" },
      { value: "voc", label: "VOC" },
      { value: "humidity", label: "Feuchte" },
      { value: "hrv", label: "WRG-Wirkungsgrad" },
      { value: "thermal", label: "Wärmeleistung (optional)" },
    ]);

    // Defensive cloning: caller mutations to stubConfig, gridOptions, or form schemas never leak.
    document.documentElement.lang = "en";
    const roomMeta = cardMeta("meltem-room-card");
    const stub = roomMeta.stubConfig();
    stub.layout = "mutated";
    stub.injected = true;
    expect(roomMeta.stubConfig()).toEqual({
      type: "custom:meltem-room-card",
      layout: "full",
      show_header: true,
      show_profile_badge: true,
      kpi_mode: "all",
    });

    const defaultGrid = resolveGridOptions(roomMeta, { layout: "full" });
    defaultGrid.columns = 12;
    const tileGrid = resolveGridOptions(roomMeta, { layout: "tile" });
    tileGrid.columns = 3;
    expect(resolveGridOptions(roomMeta, { layout: "full" })).toEqual({
      columns: "full",
      rows: "auto",
    });
    expect(resolveGridOptions(roomMeta, { layout: "tile" })).toEqual({
      columns: 6,
      min_columns: 6,
      rows: "auto",
    });

    const mutableRoomForm = formOf("meltem-room-card");
    const unitField = mutableRoomForm.schema[0] as unknown as {
      name: string;
      selector: { device: { filter: { integration: string }; entity: { domain: string } } };
    };
    unitField.name = "mutated";
    unitField.selector.device.filter.integration = "other";
    unitField.selector.device.entity.domain = "light";
    const entityField = mutableRoomForm.schema[1] as unknown as {
      selector: { entity: { integration: string } };
    };
    entityField.selector.entity.integration = "other";
    mutableRoomForm.schema.pop();

    const freshRoomForm = formOf("meltem-room-card");
    const freshHrvForm = formOf("meltem-heat-recovery-card");
    expect(freshRoomForm.schema).toHaveLength(7);
    expect(freshRoomForm.schema[0]).toEqual({
      name: "unit",
      selector: {
        device: {
          filter: { integration: "meltem_ventilation" },
          entity: { integration: "meltem_ventilation", domain: "fan" },
        },
      },
    });
    expect(freshHrvForm.schema[0]).toEqual(freshRoomForm.schema[0]);
    expect(freshHrvForm.schema[1]).toEqual({
      name: "entity",
      selector: { entity: { integration: "meltem_ventilation" } },
    });

    // resolveCardSize & resolveGridOptions handle nullish and non-object configs safely.
    expect(resolveCardSize(roomMeta, undefined)).toBe(4);
    expect(resolveCardSize(roomMeta, null)).toBe(4);
    expect(resolveCardSize(roomMeta, "bad" as unknown as object)).toBe(4);
    expect(resolveGridOptions(roomMeta, null)).toEqual({ columns: "full", rows: "auto" });
    expect(resolveGridOptions(roomMeta, 42 as unknown as object)).toEqual({
      columns: "full",
      rows: "auto",
    });
  });

  it("hydrates all 9 lazy card shells into their -impl elements on mount", async () => {
    registerAllLazyCards();
    const tags = CARD_METAS.map((m) => m.tagName);
    expect(tags).toHaveLength(9);
    const elements = tags.map((tag) => document.createElement(tag));
    document.body.append(...elements);
    await vi.waitFor(() => {
      for (let i = 0; i < tags.length; i++) {
        expect(elements[i].querySelector(`${tags[i]}-impl`)).not.toBeNull();
      }
    });
  });

  it("recovers from chunk load errors with retry button and handles unmount mid-load", async () => {
    let shouldFail = true;
    class LoadedCard extends HTMLElement {
      public lastConfig: Record<string, unknown> | null = null;
      public hass?: HomeAssistant;
      setConfig(cfg: Record<string, unknown>): void {
        this.lastConfig = cfg;
      }
      getCardSize(): number {
        return 4;
      }
      getGridOptions(): Record<string, unknown> {
        return { columns: "full", rows: "auto" };
      }
    }

    const tag = "mv-test-lazy-card";
    registerLazyCard({
      tagName: tag,
      card: { type: tag, name: "Lazy Test", description: "Test" },
      stubConfig: () => ({ type: `custom:${tag}` }),
      configForm: () => ({ schema: [] }),
      cardSize: 2,
      gridOptions: { columns: "full", rows: "auto" },
      load: async () => {
        if (shouldFail) throw new Error("chunk 404");
        return LoadedCard;
      },
    });

    const Ctor = customElements.get(tag) as LazyCardConstructor;
    expect(Ctor.getStubConfig()).toEqual({ type: `custom:${tag}` });
    expect(Ctor.getConfigForm?.()).toEqual({ schema: [] });

    const el = document.createElement(tag) as SizedLazyElement;
    expect(el.getCardSize()).toBe(2);
    expect(el.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    const hass = makeMockHass();
    document.body.appendChild(el);
    el.setConfig({ unit: "slave_2", language: "de" });
    await vi.waitFor(() => {
      expect(el.querySelector(".mv-lazy-error")).not.toBeNull();
    });
    expect(el.querySelector(".mv-lazy-error")?.textContent).toContain("fehlgeschlagen");
    const retryBtn = el.querySelector<HTMLButtonElement>(".mv-lazy-retry");
    expect(retryBtn?.textContent).toBe("Erneut versuchen");
    expect(el.querySelector("style")?.textContent).toContain(".mv-lazy-retry:focus-visible");

    // Cooldown suppresses non-forced hass retries immediately after a chunk error.
    el.hass = hass;
    expect(el.hass).toBe(hass);

    shouldFail = false;
    retryBtn?.click();
    await vi.waitFor(() => {
      expect(el.querySelector(`${tag}-impl`)).not.toBeNull();
    });

    el.setConfig({ unit: "slave_3" });
    el.hass = hass;
    expect(el.hass).toBe(hass);
    const inner = el.querySelector(`${tag}-impl`) as LoadedCard;
    expect(inner.lastConfig).toEqual({ unit: "slave_3" });
    expect(inner.hass).toBe(hass);
    expect(el.getCardSize()).toBe(4);
    expect(el.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    // Direct createLazyCardClass without configForm and disconnecting mid-load.
    const delayedLoad = createDeferred<CustomElementConstructor>();
    const delayedTag = "mv-test-lazy-delayed";
    const Plain = createLazyCardClass({
      tagName: delayedTag,
      card: { type: delayedTag, name: "Plain", description: "Plain" },
      stubConfig: () => ({}),
      cardSize: 1,
      gridOptions: {},
      load: () => delayedLoad.promise,
    });
    expect("getConfigForm" in Plain).toBe(false);
    defineElementOnce(delayedTag, Plain);
    const delayedEl = document.createElement(delayedTag);
    document.body.appendChild(delayedEl);
    delayedEl.remove();
    delayedLoad.resolve(LoadedCard);
    await Promise.resolve();
    expect(delayedEl.querySelector(`${delayedTag}-impl`)).toBeNull();
  });

  it("defers chunk loads while disconnected, coalesces mid-load updates, preserves display, and supports reconnects", async () => {
    const lifecycleLog: string[] = [];
    const chunkLoad = createDeferred<CustomElementConstructor>();
    let loadCalls = 0;

    class InstrumentedCard extends HTMLElement {
      public configs: Array<Record<string, unknown>> = [];
      public hassValues: Array<HomeAssistant | null | undefined> = [];
      private _hass: HomeAssistant | null | undefined;
      setConfig(cfg: Record<string, unknown>): void {
        this.configs.push(cfg);
      }
      set hass(value: HomeAssistant | null | undefined) {
        this._hass = value;
        this.hassValues.push(value);
      }
      get hass(): HomeAssistant | null | undefined {
        return this._hass;
      }
      connectedCallback(): void {
        const host = this.parentElement as SizedLazyElement | null;
        lifecycleLog.push(
          `connected:cfg=${String(this.configs.at(-1)?.unit ?? "none")}:hass=${String(this._hass?.language ?? "none")}:hostSize=${String(host?.getCardSize())}`,
        );
      }
      getCardSize(): number {
        return 7;
      }
      getGridOptions(): Record<string, unknown> {
        return { columns: 6, rows: "auto" };
      }
    }

    const tag = "mv-test-lazy-lifecycle";
    registerLazyCard({
      tagName: tag,
      card: { type: tag, name: "Lifecycle Test", description: "Test" },
      stubConfig: () => ({ type: `custom:${tag}` }),
      cardSize: 2,
      gridOptions: { columns: "full", rows: "auto" },
      load: () => {
        loadCalls += 1;
        return chunkLoad.promise;
      },
    });
    // Re-registering an already defined tag is idempotent and skips redefining.
    registerLazyCard({
      tagName: tag,
      card: { type: tag, name: "Lifecycle Test", description: "Test" },
      stubConfig: () => ({ type: `custom:${tag}` }),
      cardSize: 2,
      gridOptions: { columns: "full", rows: "auto" },
      load: async () => InstrumentedCard,
    });

    const el1 = document.createElement(tag) as SizedLazyElement;
    const hassEn = makeMockHass({ language: "en" });
    const hassDe = makeMockHass({ language: "de" });
    const hassFr = makeMockHass({ language: "fr" });

    // Updates while disconnected never trigger chunk fetches.
    el1.setConfig({ unit: "u1" });
    el1.setConfig({ unit: "u2" });
    el1.hass = hassEn;
    el1.hass = undefined;
    el1.hass = hassDe;
    expect(loadCalls).toBe(0);
    expect(el1.hass).toBe(hassDe);

    // Explicit inline display style is preserved on connect.
    el1.style.display = "flex";
    document.body.appendChild(el1);
    expect(el1.style.display).toBe("flex");
    expect(loadCalls).toBe(1);

    // Updates arriving mid-load coalesce and do not re-trigger spec.load().
    el1.setConfig({ unit: "u3" });
    el1.hass = hassFr;
    expect(loadCalls).toBe(1);

    // A second instance mounting mid-load shares the single in-flight pendingLoad promise.
    const el2 = document.createElement(tag) as SizedLazyElement;
    document.body.appendChild(el2);
    expect(el2.style.display).toBe("block");
    expect(loadCalls).toBe(1);

    chunkLoad.resolve(InstrumentedCard);
    await vi.waitFor(
      () => {
        expect(el1.querySelector(`${tag}-impl`)).not.toBeNull();
        expect(el2.querySelector(`${tag}-impl`)).not.toBeNull();
      },
      { interval: 5 },
    );

    const inner1 = el1.querySelector(`${tag}-impl`) as InstrumentedCard;
    const inner2 = el2.querySelector(`${tag}-impl`) as InstrumentedCard;
    expect(inner1.configs).toEqual([{ unit: "u3" }]);
    expect(inner1.hassValues).toEqual([hassFr]);
    expect(inner2.configs).toEqual([]);
    expect(inner2.hassValues).toEqual([]);
    // Config, hass, and host delegation are already active inside inner.connectedCallback().
    expect(lifecycleLog[0]).toBe("connected:cfg=u3:hass=fr:hostSize=7");
    expect(lifecycleLog[1]).toBe("connected:cfg=none:hass=none:hostSize=7");
    expect(el1.getCardSize()).toBe(7);
    expect(el1.getGridOptions()).toEqual({ columns: 6, rows: "auto" });

    // Null/undefined hass updates forward cleanly after hydration.
    el1.hass = null;
    expect(el1.hass).toBeNull();
    expect(inner1.hassValues).toEqual([hassFr, null]);

    // Disconnecting and reconnecting an already hydrated wrapper keeps the same inner node.
    el1.remove();
    document.body.appendChild(el1);
    expect(el1.querySelector(`${tag}-impl`)).toBe(inner1);
    expect(loadCalls).toBe(1);

    // Subsequent instances reuse the already-defined -impl element without calling load().
    const el3 = document.createElement(tag) as SizedLazyElement;
    document.body.appendChild(el3);
    await vi.waitFor(
      () => {
        expect(el3.querySelector(`${tag}-impl`)).not.toBeNull();
      },
      { interval: 5 },
    );
    expect(loadCalls).toBe(1);

    // Fallback to spec cardSize/gridOptions when loaded card omits optional sizing methods.
    class MinimalCard extends HTMLElement {
      setConfig(_cfg: Record<string, unknown>): void {}
    }
    const minTag = "mv-test-lazy-minimal";
    registerLazyCard({
      tagName: minTag,
      card: { type: minTag, name: "Minimal", description: "Minimal" },
      stubConfig: () => ({}),
      cardSize: 5,
      gridOptions: { columns: "full", rows: "auto" },
      load: async () => MinimalCard,
    });
    const minEl = document.createElement(minTag) as SizedLazyElement;
    document.body.appendChild(minEl);
    await vi.waitFor(
      () => {
        expect(minEl.querySelector(`${minTag}-impl`)).not.toBeNull();
      },
      { interval: 5 },
    );
    expect(minEl.getCardSize()).toBe(5);
    expect(minEl.getGridOptions()).toEqual({ columns: "full", rows: "auto" });
  });

  it("handles disconnect/reconnect races, cooldown expiry, and SSR safety", async () => {
    class SimpleCard extends HTMLElement {
      setConfig(_cfg: Record<string, unknown>): void {}
    }

    // 1. Disconnect + immediate reconnect while a resolving load is in flight: stale gen aborts.
    const raceLoad = createDeferred<CustomElementConstructor>();
    let raceLoads = 0;
    const raceTag = "mv-test-lazy-race-ok";
    registerLazyCard({
      tagName: raceTag,
      card: { type: raceTag, name: "Race Ok", description: "Test" },
      stubConfig: () => ({}),
      cardSize: 2,
      gridOptions: {},
      load: () => {
        raceLoads += 1;
        return raceLoad.promise;
      },
    });
    const raceEl = document.createElement(raceTag);
    document.body.appendChild(raceEl);
    raceEl.remove();
    document.body.appendChild(raceEl);
    expect(raceLoads).toBe(1);
    raceLoad.resolve(SimpleCard);
    await vi.waitFor(
      () => {
        expect(raceEl.querySelector(`${raceTag}-impl`)).not.toBeNull();
      },
      { interval: 5 },
    );
    expect(raceEl.children).toHaveLength(1);

    // 2. Disconnect mid-rejecting load clears pendingLoad silently; reconnect retries and succeeds.
    const detachedLoad = createDeferred<CustomElementConstructor>();
    let detachLoads = 0;
    const detachFailTag = "mv-test-lazy-detach-fail";
    registerLazyCard({
      tagName: detachFailTag,
      card: { type: detachFailTag, name: "Detach Fail", description: "Test" },
      stubConfig: () => ({}),
      cardSize: 2,
      gridOptions: {},
      load: () => {
        detachLoads += 1;
        return detachLoads === 1 ? detachedLoad.promise : Promise.resolve(SimpleCard);
      },
    });
    const detachEl = document.createElement(detachFailTag);
    document.body.appendChild(detachEl);
    detachEl.remove();
    detachedLoad.reject(new Error("offline"));
    await Promise.resolve();
    await Promise.resolve();
    expect(detachEl.children).toHaveLength(0);

    document.body.appendChild(detachEl);
    await vi.waitFor(
      () => {
        expect(detachEl.querySelector(`${detachFailTag}-impl`)).not.toBeNull();
      },
      { interval: 5 },
    );
    expect(detachLoads).toBe(2);

    // 3. Disconnect + immediate reconnect mid-rejecting load: stale gen aborts, active gen renders error.
    const raceFailLoad = createDeferred<CustomElementConstructor>();
    const raceFailTag = "mv-test-lazy-race-fail";
    registerLazyCard({
      tagName: raceFailTag,
      card: { type: raceFailTag, name: "Race Fail", description: "Test" },
      stubConfig: () => ({}),
      cardSize: 2,
      gridOptions: {},
      load: () => raceFailLoad.promise,
    });
    const raceFailEl = document.createElement(raceFailTag);
    document.body.appendChild(raceFailEl);
    raceFailEl.remove();
    document.body.appendChild(raceFailEl);
    raceFailLoad.reject(new Error("transient 502"));
    await vi.waitFor(
      () => {
        expect(raceFailEl.querySelector(".mv-lazy-error")).not.toBeNull();
      },
      { interval: 5 },
    );
    expect(raceFailEl.querySelectorAll(".mv-lazy-error")).toHaveLength(1);

    // 4. Cooldown suppresses hass retries until 15s elapse, then hass auto-retries cleanly.
    let nowMs = 100_000;
    const nowSpy = vi.spyOn(Date, "now").mockImplementation(() => nowMs);
    let cooldownLoads = 0;
    const cooldownTag = "mv-test-lazy-cooldown";
    registerLazyCard({
      tagName: cooldownTag,
      card: { type: cooldownTag, name: "Cooldown", description: "Test" },
      stubConfig: () => ({}),
      cardSize: 2,
      gridOptions: {},
      load: async () => {
        cooldownLoads += 1;
        if (cooldownLoads === 1) throw new Error("temporary network loss");
        return SimpleCard;
      },
    });
    try {
      const cdEl = document.createElement(cooldownTag) as LovelaceCardElement;
      document.body.appendChild(cdEl);
      await vi.waitFor(
        () => {
          expect(cdEl.querySelector(".mv-lazy-error")).not.toBeNull();
        },
        { interval: 5 },
      );
      expect(cooldownLoads).toBe(1);

      nowMs += 10_000;
      cdEl.hass = makeMockHass();
      expect(cooldownLoads).toBe(1);

      nowMs += 5_001;
      cdEl.hass = makeMockHass();
      await vi.waitFor(
        () => {
          expect(cdEl.querySelector(`${cooldownTag}-impl`)).not.toBeNull();
        },
        { interval: 5 },
      );
      expect(cooldownLoads).toBe(2);
    } finally {
      nowSpy.mockRestore();
    }

    // 5. SSR safety when customElements is unavailable.
    vi.stubGlobal("customElements", undefined);
    try {
      expect(() =>
        registerLazyCard({
          tagName: "mv-test-lazy-ssr",
          card: { type: "mv-test-lazy-ssr", name: "SSR", description: "SSR" },
          stubConfig: () => ({}),
          cardSize: 1,
          gridOptions: {},
          load: async () => SimpleCard,
        }),
      ).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("renders XSS-safe localized EN/DE error UI, handles malformed loaders/errors, and preserves focus across retries", async () => {
    let nextOutcome: () => Promise<CustomElementConstructor> = async () => {
      throw new Error('<img src=x onerror="alert(1)">');
    };
    const tag = "mv-test-lazy-errors";
    registerLazyCard({
      tagName: tag,
      card: { type: tag, name: "Fallback Name", description: "Test" },
      cardName: (lang) =>
        lang?.startsWith("de") ? "Meltem <script>DE</script>" : "Meltem <script>EN</script>",
      stubConfig: () => ({}),
      cardSize: 2,
      gridOptions: {},
      load: () => nextOutcome(),
    });

    const outsideBtn = document.createElement("button");
    document.body.appendChild(outsideBtn);
    outsideBtn.focus();
    const el = document.createElement(tag) as LovelaceCardElement;
    document.documentElement.lang = "en";
    document.body.appendChild(el);

    // 1. English XSS-safe error card with cardName(lang), WCAG accent, and no focus stealing.
    await vi.waitFor(
      () => {
        expect(el.querySelector(".mv-lazy-error")).not.toBeNull();
      },
      { interval: 5 },
    );
    expect(document.activeElement).toBe(outsideBtn);
    expect(el.querySelector(".mv-lazy-error")?.getAttribute("role")).toBe("alert");
    expect(el.querySelector("img")).toBeNull();
    expect(el.querySelector("script")).toBeNull();
    expect(el.querySelector(".mv-lazy-error")?.textContent).toContain(
      'Failed to load Meltem <script>EN</script>: <img src=x onerror="alert(1)">',
    );
    expect(el.querySelector(".mv-lazy-retry")?.textContent).toBe("Retry");
    expect(el.querySelector("style")?.textContent).toContain("68%,var(--primary-text-color");

    // 2. Retry button disables + sets aria-busy while retry is in flight and restores focus on repeat failure.
    const slowRetry = createDeferred<CustomElementConstructor>();
    nextOutcome = () => slowRetry.promise;
    const firstRetryBtn = el.querySelector<HTMLButtonElement>(".mv-lazy-retry");
    expect(firstRetryBtn).not.toBeNull();
    if (!firstRetryBtn) return;
    firstRetryBtn.focus();
    expect(document.activeElement).toBe(firstRetryBtn);
    firstRetryBtn.click();
    expect(firstRetryBtn.disabled).toBe(true);
    expect(firstRetryBtn.getAttribute("aria-busy")).toBe("true");

    slowRetry.reject("   plain string failure   ");
    await vi.waitFor(
      () => {
        expect(el.querySelector(".mv-lazy-error")?.textContent).toContain("plain string failure");
      },
      { interval: 5 },
    );
    const secondRetryBtn = el.querySelector<HTMLButtonElement>(".mv-lazy-retry");
    expect(secondRetryBtn).not.toBeNull();
    expect(secondRetryBtn).not.toBe(firstRetryBtn);
    expect(secondRetryBtn?.disabled).toBe(false);
    expect(document.activeElement).toBe(secondRetryBtn);

    // 3. Verify all error normalization shapes in both EN and DE (blank Error/name, string, object, throwing getter, non-constructor).
    const blankNameErr = new Error("   ");
    blankNameErr.name = "   ";
    const throwingGetterErr = {};
    Object.defineProperty(throwingGetterErr, "message", {
      get() {
        throw new Error("getter exploded");
      },
    });
    const cases: Array<{
      lang: string;
      outcome: () => Promise<CustomElementConstructor>;
      expected: string;
    }> = [
      { lang: "en", outcome: async () => Promise.reject(new Error("   ")), expected: ": Error" },
      {
        lang: "en",
        outcome: async () => Promise.reject(blankNameErr),
        expected: ": Unknown error",
      },
      {
        lang: "de",
        outcome: async () => Promise.reject("   "),
        expected: "Laden von Meltem <script>DE</script> fehlgeschlagen: Unbekannter Fehler",
      },
      {
        lang: "en",
        outcome: async () => Promise.reject({ message: "  gateway 503  " }),
        expected: ": gateway 503",
      },
      {
        lang: "en",
        outcome: async () => Promise.reject({ message: "   " }),
        expected: ": Unknown error",
      },
      { lang: "en", outcome: async () => Promise.reject(null), expected: ": Unknown error" },
      {
        lang: "de",
        outcome: async () => Promise.reject(throwingGetterErr),
        expected: ": Unbekannter Fehler",
      },
      {
        lang: "en",
        outcome: async () => null as unknown as CustomElementConstructor,
        expected: "did not return a constructor",
      },
    ];
    for (const c of cases) {
      const prevBox = el.querySelector(".mv-lazy-error");
      nextOutcome = c.outcome;
      el.setConfig({ language: c.lang });
      await vi.waitFor(
        () => {
          const nextBox = el.querySelector(".mv-lazy-error");
          expect(nextBox).not.toBeNull();
          expect(nextBox).not.toBe(prevBox);
        },
        { interval: 5 },
      );
      expect(el.querySelector(".mv-lazy-error")?.textContent).toContain(c.expected);
    }

    // 4. Clicking a retained detached Retry button is a safe no-op.
    const retainedBtn = el.querySelector<HTMLButtonElement>(".mv-lazy-retry");
    expect(retainedBtn).not.toBeNull();
    el.remove();
    retainedBtn?.click();
    expect(retainedBtn?.disabled).toBe(false);

    // 5. Shadow-DOM hosted card preserves Retry button focus across repeat failures.
    const shadowHost = document.createElement("div");
    const shadowRoot = shadowHost.attachShadow({ mode: "open" });
    document.body.appendChild(shadowHost);
    nextOutcome = async () => Promise.reject(new Error("shadow first fail"));
    const shadowEl = document.createElement(tag) as LovelaceCardElement;
    shadowRoot.appendChild(shadowEl);
    await vi.waitFor(
      () => {
        expect(shadowEl.querySelector(".mv-lazy-error")?.textContent).toContain(
          "shadow first fail",
        );
      },
      { interval: 5 },
    );
    const shadowRetry1 = shadowEl.querySelector<HTMLButtonElement>(".mv-lazy-retry");
    expect(shadowRetry1).not.toBeNull();
    shadowRetry1?.focus();
    expect(shadowRoot.activeElement).toBe(shadowRetry1);
    nextOutcome = async () => Promise.reject(new Error("shadow second fail"));
    shadowRetry1?.click();
    await vi.waitFor(
      () => {
        expect(shadowEl.querySelector(".mv-lazy-error")?.textContent).toContain(
          "shadow second fail",
        );
      },
      { interval: 5 },
    );
    const shadowRetry2 = shadowEl.querySelector<HTMLButtonElement>(".mv-lazy-retry");
    expect(shadowRetry2).not.toBeNull();
    expect(shadowRetry2).not.toBe(shadowRetry1);
    expect(shadowRoot.activeElement).toBe(shadowRetry2);

    // 6. Synchronous error thrown inside inner.setConfig() rolls back cleanly and recovers when fixed.
    class ValidatingCard extends HTMLElement {
      setConfig(cfg: Record<string, unknown>): void {
        if (cfg.bad) throw new Error("invalid card config");
      }
    }
    const cfgErrTag = "mv-test-lazy-cfg-err";
    registerLazyCard({
      tagName: cfgErrTag,
      card: { type: cfgErrTag, name: "Config Check", description: "Test" },
      stubConfig: () => ({}),
      cardSize: 2,
      gridOptions: {},
      load: async () => ValidatingCard,
    });
    const cfgEl = document.createElement(cfgErrTag) as LovelaceCardElement;
    cfgEl.setConfig({ bad: true });
    document.body.appendChild(cfgEl);
    await vi.waitFor(
      () => {
        expect(cfgEl.querySelector(".mv-lazy-error")?.textContent).toContain("invalid card config");
      },
      { interval: 5 },
    );
    expect(cfgEl.querySelector(`${cfgErrTag}-impl`)).toBeNull();

    cfgEl.setConfig({ bad: false });
    await vi.waitFor(
      () => {
        expect(cfgEl.querySelector(`${cfgErrTag}-impl`)).not.toBeNull();
      },
      { interval: 5 },
    );
  });

  it("evaluates index.ts in strategy-first order, idempotently across reloads, and safely in SSR", async () => {
    const expectedStrategies = [
      "ll-strategy-dashboard-meltem-ventilation",
      "ll-strategy-view-meltem-ventilation",
      "ll-strategy-section-meltem-ventilation",
    ];
    const expectedCardTags = CARD_METAS.map((m) => m.tagName);

    const defined = new Map<string, CustomElementConstructor>();
    const defineOrder: string[] = [];
    const defineSpy = vi.fn((tag: string, ctor: CustomElementConstructor) => {
      if (defined.has(tag)) {
        throw new DOMException(`${tag} already defined`, "NotSupportedError");
      }
      defined.set(tag, ctor);
      defineOrder.push(tag);
    });

    const prevCustomCards = window.customCards;
    const registeredCardTypes = () => (window.customCards ?? []).map((c) => c.type);
    try {
      vi.stubGlobal("customElements", {
        get: (tag: string) => defined.get(tag),
        define: defineSpy,
      });
      delete window.customCards;

      // 1. Fresh evaluation registers all 3 Lovelace strategies before all 9 lazy card shells.
      vi.resetModules();
      await import("../src/index.ts");

      expect(defineOrder).toEqual([...expectedStrategies, ...expectedCardTags]);
      expect(registeredCardTypes()).toEqual(expectedCardTags);
      const initialCtors = new Map(defined);

      // 2. Re-evaluating index.ts (simulating HA `?v=` cache-busted resource reload) is idempotent.
      vi.resetModules();
      await import("../src/index.ts");

      expect(defineSpy).toHaveBeenCalledTimes(expectedStrategies.length + expectedCardTags.length);
      expect(registeredCardTypes()).toEqual(expectedCardTags);
      for (const [tag, ctor] of initialCtors) {
        expect(defined.get(tag)).toBe(ctor);
      }

      // 3. SSR environment without customElements, window, or document evaluates cleanly.
      vi.stubGlobal("customElements", undefined);
      vi.stubGlobal("window", undefined);
      vi.stubGlobal("document", undefined);
      vi.resetModules();
      await expect(import("../src/index.ts")).resolves.toBeDefined();
    } finally {
      vi.unstubAllGlobals();
      if (prevCustomCards === undefined) {
        delete window.customCards;
      } else {
        window.customCards = prevCustomCards;
      }
    }
  });
});
