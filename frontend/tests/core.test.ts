import { describe, expect, it, vi } from "vitest";

import { MeltemClimateChartCard } from "../src/cards/climate_chart/climate-chart-card.ts";
import { MeltemClimateMatrixCard } from "../src/cards/climate_matrix/climate-matrix-card.ts";
import { MeltemCrossVentilationCard } from "../src/cards/cross_vent/cross-vent-card.ts";
import { MeltemFilterMaintenanceCard } from "../src/cards/filters/filter-maintenance-card.ts";
import { MeltemHouseControlCard } from "../src/cards/house/house-card.ts";
import { MeltemHeatRecoveryCard } from "../src/cards/hrv/hrv-card.ts";
import {
  createLazyCardClass,
  registerAllLazyCards,
  registerLazyCard,
} from "../src/cards/lazy_wrappers.ts";
import { cardMeta, findCardMeta } from "../src/cards/meta.ts";
import { MeltemRoomCard } from "../src/cards/room/room-card.ts";
import {
  buildEntityWatchKey,
  callHaService,
  canNavigateRoom,
  co2ChipTone,
  computeWriteStatusBadge,
  dispatchMoreInfo,
  focusShadowElement,
  formatDehumTooltip,
  handleSpaLinkClick,
  isTerminalWriteIssue,
  navigateToLovelacePath,
  normalizeTargetRef,
  resolveCardLabels,
  resolveCardLang,
  resolveNavigationPath,
  resolveRoomHref,
  runSequentialUnitWrites,
  tCard,
} from "../src/cards/shared.ts";
import { MeltemSystemHealthCard } from "../src/cards/system_health/system-health-card.ts";
import { MeltemUnitSettingsCard } from "../src/cards/unit_settings/unit-settings-card.ts";
import { defaultErrorFallback, extractHaErrorMessage } from "../src/errors.ts";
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
import { unrefTimer } from "../src/shared/timer.ts";
import {
  MeltemDashboardStrategy,
  MeltemSectionStrategy,
  MeltemViewStrategy,
} from "../src/strategy.ts";
import { dismissFallbackToast, showToast } from "../src/toast.ts";
import type { HomeAssistant } from "../src/types.ts";
import { captureEvents, makeMockHass, mockCallWS, settle } from "./helpers/hass.ts";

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

  it("resolves card languages, i18n labels, navigation paths, and HA services", async () => {
    const callService = vi.fn(async () => ({}));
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

    const unrefSpy = vi.fn();
    unrefTimer({ unref: unrefSpy });
    expect(unrefSpy).toHaveBeenCalledOnce();

    const target = new EventTarget();
    const moreInfo = captureEvents<{ entityId: string }>(target, "hass-more-info");
    dispatchMoreInfo(target, "");
    expect(moreInfo.events).toEqual([]);
    dispatchMoreInfo(target, "fan.meltem_living_supply");
    expect(moreInfo.events).toEqual([{ entityId: "fan.meltem_living_supply" }]);
    moreInfo.stop();

    expect(resolveNavigationPath("/meltem-ventilation/overview", "room-slave-2")).toBe(
      "/meltem-ventilation/room-slave-2",
    );
    expect(resolveNavigationPath("/meltem-ventilation", "room-slave-2")).toBe(
      "/meltem-ventilation/room-slave-2",
    );
    expect(resolveNavigationPath("", "room-slave-2")).toBe("/room-slave-2");
    expect(resolveNavigationPath("/a/b", "///abs/path")).toBe("/abs/path");
    expect(resolveNavigationPath("/a/b", "  ")).toBe("/a/b");

    const nav = captureEvents(window, "location-changed");
    navigateToLovelacePath("room-slave-2");
    navigateToLovelacePath(undefined);
    expect(nav.events).toHaveLength(1);
    nav.stop();

    await callHaService(hass, "meltem_ventilation", "set_airflow", { supply_airflow: 40 });
    await callHaService(
      hass,
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 30 },
      { device_id: "d1" },
    );
    expect(callService).toHaveBeenCalledTimes(2);

    const wsOnly = makeMockHass();
    await callHaService(wsOnly, "switch", "turn_on", {}, { entity_id: "switch.x" });
    await callHaService(wsOnly, "switch", "turn_off");
    expect(wsOnly.callWS).toHaveBeenCalledWith({
      type: "call_service",
      domain: "switch",
      service: "turn_on",
      service_data: {},
      target: { entity_id: "switch.x" },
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
    const shell = document.createElement("home-assistant") as HTMLElement & {
      hass?: { language?: string };
    };
    shell.hass = { language: "de-CH" };
    document.body.appendChild(shell);
    expect(detectLang(undefined, undefined, undefined, { includeBrowser: true })).toBe("de-CH");
    shell.remove();
    document.documentElement.lang = "";
    expect(detectLang(undefined, undefined, undefined, { includeBrowser: true })).toBe(
      navigator.language,
    );
    document.documentElement.lang = "en";

    // settle() resolves cleanly even when fake timers are active.
    vi.useFakeTimers();
    try {
      await settle({ updateComplete: Promise.resolve(true) });
    } finally {
      vi.useRealTimers();
    }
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

    const nav = captureEvents(window, "location-changed");
    handleSpaLinkClick(new MouseEvent("click", { button: 0 }), null);
    handleSpaLinkClick(new MouseEvent("click", { button: 0, ctrlKey: true }), "/x");
    const primaryClick = new MouseEvent("click", { button: 0, cancelable: true });
    handleSpaLinkClick(primaryClick, "/x");
    expect(primaryClick.defaultPrevented).toBe(true);
    expect(nav.events).toHaveLength(1);
    nav.stop();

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
});

describe("registry, toast, strategies & lazy wrappers", () => {
  it("registers custom cards without duplicates and resolves cardMeta", () => {
    delete window.customCards;
    const card = { type: "meltem-test-card", name: "Test", description: "Desc" };
    const card2 = { type: "meltem-test-card-2", name: "Test 2", description: "Desc 2" };
    registerCustomCard(card);
    registerCustomCard(card);
    registerCustomCard(card2);
    expect(window.customCards).toHaveLength(2);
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
  });

  it("shows fallback toast, auto-dismisses, and respects home-assistant shell", () => {
    vi.useFakeTimers();
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    try {
      showToast("  ", { kind: "info" });
      expect(toasts.events).toHaveLength(0);

      showToast("Saved airflow", { kind: "success", durationMs: 50 });
      expect(toasts.events.map((e) => e.message)).toEqual(["Saved airflow"]);
      expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Saved airflow");
      vi.advanceTimersByTime(60);
      expect(document.getElementById("mv-fallback-toast")).toBeNull();

      showToast("First", { kind: "info", durationMs: Number.NaN });
      showToast("Second", { kind: "error", durationMs: 100 });
      dismissFallbackToast();
      expect(document.getElementById("mv-fallback-toast")).toBeNull();

      const disconnectedHost = document.createElement("div");
      showToast("Disconnected", { host: disconnectedHost, kind: "warning", durationMs: 0 });
      const host = document.createElement("div");
      document.body.appendChild(host);
      showToast("Warning", { host, kind: "warning", durationMs: 0 });
      showToast("Err", { kind: "error", disableFallback: true });

      const haShell = document.createElement("home-assistant");
      document.body.appendChild(haShell);
      dismissFallbackToast();
      showToast("Inside HA", { kind: "info" });
      expect(document.getElementById("mv-fallback-toast")).toBeNull();
    } finally {
      toasts.stop();
      vi.useRealTimers();
    }
  });

  it("generates dashboard, view, and section strategies over WebSocket", async () => {
    const callWS = mockCallWS(async (msg) => ({ echo: msg, views: [] }));
    const hass = makeMockHass({ language: "de", callWS });

    const dashPlain = await MeltemDashboardStrategy.generate(undefined, hass);
    expect(dashPlain.title).toBeUndefined();
    const dash = await MeltemDashboardStrategy.generate({ title: "Custom" }, hass);
    expect(dash.title).toBe("Custom");
    expect(callWS).toHaveBeenCalledWith({
      type: "meltem_ventilation/dashboard_config",
      language: "de",
    });

    const viewDefault = await MeltemViewStrategy.generate(
      undefined,
      makeMockHass({ language: undefined, callWS }),
    );
    expect(viewDefault.title).toBeUndefined();
    const view = await MeltemViewStrategy.generate(
      { view: "room", unit: "slave_2", title: "Wohnzimmer", icon: "mdi:fan", path: "living" },
      hass,
    );
    expect(view.title).toBe("Wohnzimmer");
    expect(view.icon).toBe("mdi:fan");
    expect(view.path).toBe("living");

    const sec = await MeltemSectionStrategy.generate(
      { section: "room", unit: "slave_2", column_span: 2 },
      hass,
    );
    expect(sec.column_span).toBe(2);
    const secDefault = await MeltemSectionStrategy.generate({ column_span: -1 }, hass);
    expect(secDefault.column_span).toBeUndefined();
  });

  it("verifies static metadata, config forms (EN/DE), and default sizes across all 9 cards", () => {
    registerAllLazyCards();
    expect(customElements.get("meltem-health-maintenance-card")).toBeUndefined();

    type CardCtor = {
      getStubConfig: () => Record<string, unknown>;
      getConfigForm: () => {
        schema: Array<{ name: string; selector?: Record<string, unknown> }>;
        computeLabel: (s: { name: string }) => string;
      };
    };
    type CardInstance = HTMLElement & {
      setConfig: (c: Record<string, unknown>) => void;
      getCardSize: () => number;
      getGridOptions: () => Record<string, unknown>;
    };

    const specs: Array<{
      tag: string;
      directClass: CardCtor & (new () => CardInstance);
      unitScoped?: boolean;
      stubMatch: Record<string, unknown>;
      defaultSize: number;
      enLabel: [string, string];
      deLabel: [string, string];
    }> = [
      {
        tag: "meltem-room-card",
        directClass: MeltemRoomCard as unknown as CardCtor & (new () => CardInstance),
        unitScoped: true,
        stubMatch: { type: "custom:meltem-room-card", kpi_mode: "all", show_profile_badge: true },
        defaultSize: 4,
        enLabel: ["layout", "Card layout"],
        deLabel: ["layout", "Kartenlayout"],
      },
      {
        tag: "meltem-house-control-card",
        directClass: MeltemHouseControlCard as unknown as CardCtor & (new () => CardInstance),
        stubMatch: { type: "custom:meltem-house-control-card" },
        defaultSize: 3,
        enLabel: ["show_header", "Show card header"],
        deLabel: ["show_header", "Kartenkopf anzeigen"],
      },
      {
        tag: "meltem-cross-ventilation-card",
        directClass: MeltemCrossVentilationCard as unknown as CardCtor & (new () => CardInstance),
        stubMatch: { type: "custom:meltem-cross-ventilation-card" },
        defaultSize: 5,
        enLabel: ["default_airflow", "m³/h"],
        deLabel: ["default_balance_airflow", "ausgleichen"],
      },
      {
        tag: "meltem-heat-recovery-card",
        directClass: MeltemHeatRecoveryCard as unknown as CardCtor & (new () => CardInstance),
        unitScoped: true,
        stubMatch: { type: "custom:meltem-heat-recovery-card", show_unit_badge: true },
        defaultSize: 4,
        enLabel: ["show_unit_badge", "unit name"],
        deLabel: ["show_unit_badge", "Gerätenamen"],
      },
      {
        tag: "meltem-climate-chart-card",
        directClass: MeltemClimateChartCard as unknown as CardCtor & (new () => CardInstance),
        unitScoped: true,
        stubMatch: { type: "custom:meltem-climate-chart-card", show_profile_badge: true },
        defaultSize: 4,
        enLabel: ["scope", "Chart scope"],
        deLabel: ["scope", "Diagrammbereich"],
      },
      {
        tag: "meltem-climate-matrix-card",
        directClass: MeltemClimateMatrixCard as unknown as CardCtor & (new () => CardInstance),
        stubMatch: { type: "custom:meltem-climate-matrix-card", show_header: true },
        defaultSize: 3,
        enLabel: ["room_navigation_enabled", "room view"],
        deLabel: ["room_navigation_enabled", "Links zu Raumansichten"],
      },
      {
        tag: "meltem-unit-settings-card",
        directClass: MeltemUnitSettingsCard as unknown as CardCtor & (new () => CardInstance),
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
        directClass: MeltemFilterMaintenanceCard as unknown as CardCtor & (new () => CardInstance),
        stubMatch: { type: "custom:meltem-filter-maintenance-card", show_header: true },
        defaultSize: 3,
        enLabel: ["room_navigation_enabled", "room view"],
        deLabel: ["room_navigation_enabled", "Links zu Raumansichten"],
      },
      {
        tag: "meltem-system-health-card",
        directClass: MeltemSystemHealthCard as unknown as CardCtor & (new () => CardInstance),
        stubMatch: { type: "custom:meltem-system-health-card", show_header: true },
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
      const lazyCtor = customElements.get(spec.tag) as unknown as CardCtor | undefined;
      expect(lazyCtor, `missing lazy registration for ${spec.tag}`).toBeDefined();

      // Verify both lazy wrapper and direct class expose matching static metadata.
      for (const ctor of [lazyCtor!, spec.directClass]) {
        expect(ctor.getStubConfig()).toMatchObject(spec.stubMatch);
        document.documentElement.lang = "en";
        const enForm = ctor.getConfigForm();
        expect(enForm.schema).toBeDefined();
        if (spec.unitScoped) {
          expect(enForm.schema.find((f) => f.name === "unit")?.selector).toEqual(
            expectedDeviceSelector,
          );
        }
        expect(enForm.computeLabel({ name: spec.enLabel[0] })).toContain(spec.enLabel[1]);
        document.documentElement.lang = "de";
        expect(ctor.getConfigForm().computeLabel({ name: spec.deLabel[0] })).toContain(
          spec.deLabel[1],
        );
      }

      // Verify default getCardSize & getGridOptions on both lazy shell and direct class instance.
      const lazyEl = document.createElement(spec.tag) as CardInstance;
      lazyEl.setConfig({ show_header: true });
      expect(lazyEl.getCardSize()).toBe(spec.defaultSize);
      expect(lazyEl.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

      const directTag = `mv-meta-${spec.tag}`;
      defineElementOnce(directTag, spec.directClass as unknown as CustomElementConstructor);
      const directEl = document.createElement(directTag) as CardInstance;
      expect(directEl.getCardSize()).toBe(spec.defaultSize);
      expect(directEl.getGridOptions()).toEqual({ columns: "full", rows: "auto" });
    }

    // Card-specific config form details (select options, unknown key fallback, HA shell locale override).
    const roomCtor = customElements.get("meltem-room-card") as unknown as CardCtor;
    const chartCtor = customElements.get("meltem-climate-chart-card") as unknown as CardCtor;
    document.documentElement.lang = "en";
    expect(cardMeta("meltem-room-card").card.name).toBe("Meltem Room Ventilation");
    expect(cardMeta("meltem-room-card").card.description).toContain("metrics");
    document.documentElement.lang = "de";
    expect(cardMeta("meltem-room-card").card.name).toBe("Meltem Raumlüftung");
    expect(cardMeta("meltem-room-card").card.description).toContain("Luftstromsteuerung");
    document.documentElement.lang = "en";
    const layoutOptsEn = (
      roomCtor.getConfigForm().schema.find((f) => f.name === "layout")?.selector as {
        select?: { options?: Array<{ value: string; label: string }> };
      }
    )?.select?.options;
    expect(layoutOptsEn).toEqual([
      { value: "full", label: "Full" },
      { value: "compact", label: "Compact" },
      { value: "tile", label: "Tile" },
    ]);
    const metricOptsEn = (
      chartCtor.getConfigForm().schema.find((f) => f.name === "default_metric")?.selector as {
        select?: { options?: Array<{ value: string; label: string }> };
      }
    )?.select?.options;
    expect(metricOptsEn?.some((o) => o.value === "thermal")).toBe(true);
    expect(roomCtor.getConfigForm().computeLabel({ name: "unknown_key" })).toBe("unknown_key");

    const haShell = document.createElement("home-assistant") as HTMLElement & {
      hass?: { locale?: { language?: string } };
    };
    haShell.hass = { locale: { language: "de-DE" } };
    document.body.appendChild(haShell);
    expect(roomCtor.getConfigForm().computeLabel({ name: "layout" })).toBe("Kartenlayout");
    const layoutOptsDe = (
      roomCtor.getConfigForm().schema.find((f) => f.name === "layout")?.selector as {
        select?: { options?: Array<{ value: string; label: string }> };
      }
    )?.select?.options;
    expect(layoutOptsDe).toEqual([
      { value: "full", label: "Vollständig" },
      { value: "compact", label: "Kompakt" },
      { value: "tile", label: "Kachel" },
    ]);
    haShell.remove();
    document.documentElement.lang = "en";

    // Pre-hydration dynamic getCardSize & getGridOptions parity on lazy wrappers.
    const roomLazy = document.createElement("meltem-room-card") as CardInstance;
    roomLazy.setConfig({ unit: "slave_2", layout: "full" });
    expect(roomLazy.getCardSize()).toBe(4);
    expect(roomLazy.getGridOptions()).toEqual({ columns: "full", rows: "auto" });
    roomLazy.setConfig({ unit: "slave_2", layout: "compact" });
    expect(roomLazy.getCardSize()).toBe(3);
    roomLazy.setConfig({ unit: "slave_2", layout: "tile" });
    expect(roomLazy.getCardSize()).toBe(2);
    expect(roomLazy.getGridOptions()).toEqual({ columns: 6, min_columns: 6, rows: "auto" });

    const settingsLazy = document.createElement("meltem-unit-settings-card") as CardInstance;
    settingsLazy.setConfig({ unit: "slave_2" });
    expect(settingsLazy.getCardSize()).toBe(3);
    settingsLazy.setConfig({ unit: "slave_2", default_expand_curves: true });
    expect(settingsLazy.getCardSize()).toBe(6);
  });

  it("hydrates all 9 lazy card shells into their -impl elements on mount", async () => {
    registerAllLazyCards();
    const tags = [
      "meltem-room-card",
      "meltem-house-control-card",
      "meltem-cross-ventilation-card",
      "meltem-heat-recovery-card",
      "meltem-climate-chart-card",
      "meltem-climate-matrix-card",
      "meltem-unit-settings-card",
      "meltem-filter-maintenance-card",
      "meltem-system-health-card",
    ];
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

    const Ctor = customElements.get(tag) as CustomElementConstructor & {
      getStubConfig: () => Record<string, unknown>;
      getConfigForm: () => Record<string, unknown>;
    };
    expect(Ctor.getStubConfig()).toEqual({ type: `custom:${tag}` });
    expect(Ctor.getConfigForm()).toEqual({ schema: [] });

    const el = document.createElement(tag) as HTMLElement & {
      hass?: HomeAssistant;
      setConfig: (c: Record<string, unknown>) => void;
      getCardSize: () => number;
      getGridOptions: () => Record<string, unknown>;
    };
    expect(el.getCardSize()).toBe(2);
    expect(el.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    const hass = makeMockHass();
    document.body.appendChild(el);
    el.setConfig({ unit: "slave_2", language: "de" });
    await vi.waitFor(() => {
      expect(el.querySelector(".mv-lazy-error")).not.toBeNull();
    });
    expect(el.querySelector(".mv-lazy-error")?.textContent).toContain("fehlgeschlagen");
    expect(el.querySelector(".mv-lazy-retry")?.textContent).toBe("Erneut versuchen");
    expect(el.querySelector("style")?.textContent).toContain(".mv-lazy-retry:focus-visible");

    // Cooldown suppresses non-forced hass retries immediately after a chunk error.
    el.hass = hass;
    expect(el.hass).toBe(hass);

    shouldFail = false;
    (el.querySelector(".mv-lazy-retry") as HTMLButtonElement).click();
    await vi.waitFor(() => {
      expect(el.querySelector(`${tag}-impl`)).not.toBeNull();
    });

    el.setConfig({ unit: "slave_3" });
    el.hass = hass;
    expect(el.hass).toBe(hass);
    expect(el.getCardSize()).toBe(4);
    expect(el.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    // Direct createLazyCardClass without configForm and disconnecting mid-load.
    let resolveDelayed!: (c: CustomElementConstructor) => void;
    const delayedTag = "mv-test-lazy-delayed";
    const Plain = createLazyCardClass({
      tagName: delayedTag,
      card: { type: delayedTag, name: "Plain", description: "Plain" },
      stubConfig: () => ({}),
      cardSize: 1,
      gridOptions: {},
      load: () =>
        new Promise((res) => {
          resolveDelayed = res;
        }),
    });
    expect("getConfigForm" in Plain).toBe(false);
    defineElementOnce(delayedTag, Plain);
    const delayedEl = document.createElement(delayedTag);
    document.body.appendChild(delayedEl);
    delayedEl.remove();
    resolveDelayed(LoadedCard);
    await Promise.resolve();
  });
});
