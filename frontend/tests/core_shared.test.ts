import { describe, expect, it, vi } from "vitest";

import {
  buildEntityWatchKey,
  buildSensorReturnTargets,
  callHaService,
  canNavigateRoom,
  co2ChipTone,
  computeWriteStatusBadge,
  detectDarkTheme,
  dispatchMoreInfo,
  focusShadowElement,
  formatDehumTooltip,
  handleRovingTabKeydown,
  handleSpaLinkClick,
  interpolateTemplate,
  isSensorCapableUnit,
  isSensorControlledOperationMode,
  isTerminalWriteIssue,
  navigateToLovelacePath,
  normalizeCardLocale,
  normalizeTargetRef,
  planSensorReturn,
  resolveCardLabels,
  resolveCardLang,
  resolveNavigationPath,
  resolveRoomHref,
  runSequentialUnitWrites,
  SUPPORTED_CARD_LOCALES,
  tCard,
} from "../src/cards/shared.ts";
import { COMMON_UI_I18N } from "../src/generated/i18n/common.ts";
import {
  cleanEntityId,
  convertTemperature,
  detectLang,
  finiteNumber,
  formatAirflow,
  formatDashSep,
  formatDateTime,
  formatDecimal,
  formatInteger,
  formatPercent,
  formatSignedDecimal,
  formatSignedTemperatureDelta,
  formatTemperature,
  isFiniteNumber,
  isGermanLang,
  resolveIntlLocale,
  resolveTemperatureUnit,
  safeDomId,
} from "../src/shared/format.ts";
import { type TimerHandle, unrefTimer } from "../src/shared/timer.ts";
import {
  CLIMATE_CHART_SELECT_UNIT_EVENT,
  DEVICE_CONFIG_SELECT_UNIT_EVENT,
  WS_COMMANDS,
} from "../src/shared/ws_commands.ts";
import { dismissFallbackToast, showToast } from "../src/toast.ts";
import type { HomeAssistant } from "../src/types.ts";
import type { HomeAssistantShellEl } from "./helpers/core.ts";
import { captureEvents, makeMockHass, mockCallService, settle } from "./helpers/hass.ts";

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

    expect(CLIMATE_CHART_SELECT_UNIT_EVENT).toBe("meltem-climate-chart-select-unit");
    expect(DEVICE_CONFIG_SELECT_UNIT_EVENT).toBe("meltem-device-config-select-unit");
    expect(Object.values(WS_COMMANDS).every((cmd) => cmd.startsWith("meltem_ventilation/"))).toBe(
      true,
    );
    expect(isFiniteNumber(42)).toBe(true);
    expect(isFiniteNumber(Number.NaN)).toBe(false);
    expect(isFiniteNumber("42")).toBe(false);
    expect(finiteNumber(12.5)).toBe(12.5);
    expect(finiteNumber(Number.POSITIVE_INFINITY)).toBeNull();
    expect(finiteNumber(null)).toBeNull();
    expect(cleanEntityId("  sensor.meltem_temp  ")).toBe("sensor.meltem_temp");
    expect(cleanEntityId("   ")).toBeUndefined();
    expect(cleanEntityId(null)).toBeUndefined();
    expect(safeDomId("slave:2/foo bar")).toBe("slave_2_foo_bar");
    expect(
      interpolateTemplate("{a} -> {b} ({constructor}) {missing}", {
        a: "{b}",
        b: 42,
      }),
    ).toBe("{b} -> 42 ({constructor}) {missing}");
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
    const progress: Array<[number, number]> = [];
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
      (completed, total) => {
        progress.push([completed, total]);
      },
    );
    expect(okRes).toEqual({ ok: true, updated: ["Living", "Bath"], aborted: false });
    expect(order).toEqual(["Living", "Bath"]);
    expect(progress).toEqual([
      [1, 2],
      [2, 2],
    ]);

    // onProgress reports completed targets before failure and stays quiet once aborted.
    const partialProgress: Array<[number, number]> = [];
    const partialWithProgress = await runSequentialUnitWrites(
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
      (completed, total) => {
        partialProgress.push([completed, total]);
      },
    );
    expect(partialWithProgress.ok).toBe(false);
    expect(partialProgress).toEqual([[1, 2]]);

    let progressActive = true;
    const abortedProgress: Array<[number, number]> = [];
    const abortedWithProgress = await runSequentialUnitWrites(
      [
        {
          unitName: "Living",
          run: async () => {
            progressActive = false;
          },
        },
      ],
      "en",
      () => progressActive,
      (completed, total) => {
        abortedProgress.push([completed, total]);
      },
    );
    expect(abortedWithProgress.aborted).toBe(true);
    expect(abortedProgress).toEqual([]);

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

    // German error localization for invalid service and missing transport.
    const deHass = makeMockHass({ language: "de" });
    await expect(callHaService(deHass, " ", "turn_on")).rejects.toThrow(
      "Ungültiger Home-Assistant-Dienst",
    );
    const deNoTransportHass = { language: "de" } as unknown as HomeAssistant;
    await expect(callHaService(deNoTransportHass, "fan", "turn_on")).rejects.toThrow(
      "kann nicht aufgerufen werden",
    );

    // SUPPORTED_CARD_LOCALES, normalizeCardLocale, and re-exported handleRovingTabKeydown.
    expect(SUPPORTED_CARD_LOCALES).toEqual(["en", "de"]);
    expect(normalizeCardLocale("de")).toBe("de");
    expect(normalizeCardLocale("de_AT")).toBe("de");
    expect(normalizeCardLocale("en-US")).toBe("en");
    expect(normalizeCardLocale("fr-FR")).toBe("en");
    expect(normalizeCardLocale(null)).toBe("en");
    expect(typeof handleRovingTabKeydown).toBe("function");

    // detectDarkTheme: explicit hass.themes.darkMode, CSS variable hex3/hex6/rgb luminance, and matchMedia fallback.
    const themeHost = document.createElement("div");
    document.body.appendChild(themeHost);
    expect(detectDarkTheme(themeHost, makeMockHass({ themes: { darkMode: true } }))).toBe(true);
    expect(detectDarkTheme(themeHost, makeMockHass({ themes: { darkMode: false } }))).toBe(false);

    themeHost.style.setProperty("--ha-card-background", "#1c1c1c");
    expect(detectDarkTheme(themeHost, makeMockHass())).toBe(true);
    themeHost.style.setProperty("--ha-card-background", "#fff");
    expect(detectDarkTheme(themeHost, makeMockHass())).toBe(false);
    themeHost.style.removeProperty("--ha-card-background");
    themeHost.style.setProperty("--card-background-color", "rgb(20, 22, 26)");
    expect(detectDarkTheme(themeHost, makeMockHass())).toBe(true);
    themeHost.style.setProperty("--card-background-color", "invalid-color");
    expect(detectDarkTheme(themeHost, makeMockHass())).toBe(false);
    expect(detectDarkTheme(null, null)).toBe(false);
    themeHost.remove();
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

  it("mounts fallback toasts in a persistent live container with hover/focus pause and close button", () => {
    vi.useFakeTimers();

    showToast("Saved settings", { kind: "success", durationMs: 2000 });
    const liveContainer = document.getElementById("mv-fallback-toast-live");
    const toast = document.getElementById("mv-fallback-toast");
    expect(liveContainer).not.toBeNull();
    expect(liveContainer?.getAttribute("aria-live")).toBe("polite");
    expect(toast?.parentElement).toBe(liveContainer);
    expect(toast?.textContent).toBe("Saved settings");

    const closeBtn = toast?.querySelector<HTMLButtonElement>("button.mv-fallback-toast-close");
    expect(closeBtn).not.toBeNull();
    expect(closeBtn?.type).toBe("button");
    expect(closeBtn?.getAttribute("aria-label")).toBe("Close");
    expect(closeBtn?.style.minWidth).toBe("24px");
    expect(closeBtn?.style.minHeight).toBe("24px");

    // Hover pauses auto-dismiss until mouseleave.
    vi.advanceTimersByTime(1500);
    toast?.dispatchEvent(new MouseEvent("mouseenter"));
    vi.advanceTimersByTime(5000);
    expect(document.getElementById("mv-fallback-toast")).toBe(toast);

    toast?.dispatchEvent(new MouseEvent("mouseleave"));
    vi.advanceTimersByTime(500);
    expect(document.getElementById("mv-fallback-toast")).toBe(toast);
    vi.advanceTimersByTime(600);
    expect(document.getElementById("mv-fallback-toast")).toBeNull();
    // Persistent live container remains mounted after toast dismissal.
    expect(document.getElementById("mv-fallback-toast-live")).toBe(liveContainer);

    // Focus inside toast pauses dismissal; internal focusout keeps it paused; external focusout resumes.
    showToast("Write error", { kind: "error", durationMs: 2000 });
    expect(liveContainer?.getAttribute("aria-live")).toBe("assertive");
    const errToast = document.getElementById("mv-fallback-toast");
    const errClose = errToast?.querySelector<HTMLButtonElement>("button.mv-fallback-toast-close");
    expect(errToast?.parentElement).toBe(liveContainer);

    errToast?.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    vi.advanceTimersByTime(5000);
    expect(document.getElementById("mv-fallback-toast")).toBe(errToast);

    errToast?.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: errClose }));
    vi.advanceTimersByTime(5000);
    expect(document.getElementById("mv-fallback-toast")).toBe(errToast);

    // Close button dismisses cleanly without needing timer expiry.
    errClose?.click();
    expect(document.getElementById("mv-fallback-toast")).toBeNull();
    expect(document.getElementById("mv-fallback-toast-live")).toBe(liveContainer);

    // External focusout resumes countdown and dismisses.
    showToast("Retry soon", { kind: "info", durationMs: 1500 });
    const infoToast = document.getElementById("mv-fallback-toast");
    infoToast?.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    vi.advanceTimersByTime(3000);
    expect(document.getElementById("mv-fallback-toast")).toBe(infoToast);
    infoToast?.dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, relatedTarget: document.body }),
    );
    vi.advanceTimersByTime(1600);
    expect(document.getElementById("mv-fallback-toast")).toBeNull();

    dismissFallbackToast();
  });
});
