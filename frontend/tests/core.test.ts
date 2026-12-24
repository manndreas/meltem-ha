import { afterEach, describe, expect, it, vi } from "vitest";

import { minifyLitTemplates } from "../build.mjs";
import {
  createLazyCardClass,
  registerAllLazyCards,
  registerLazyCard,
} from "../src/cards/lazy_wrappers.ts";
import { cardMeta, findCardMeta } from "../src/cards/meta.ts";
import {
  callHaService,
  dispatchMoreInfo,
  navigateToLovelacePath,
  normalizeCardLocale,
  resolveCardLabels,
  resolveCardLang,
  resolveCardLangKey,
  resolveNavigationPath,
  tCard,
  unrefTimer,
} from "../src/cards/shared.ts";
import { defaultErrorFallback, extractHaErrorMessage } from "../src/errors.ts";
import { COMMON_UI_I18N } from "../src/generated/card_i18n.ts";
import { defineElementOnce, registerCustomCard } from "../src/registry.ts";
import {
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
import {
  MeltemDashboardStrategy,
  MeltemSectionStrategy,
  MeltemViewStrategy,
} from "../src/strategy.ts";
import { dismissFallbackToast, showToast } from "../src/toast.ts";
import type { HomeAssistant } from "../src/types.ts";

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
    const imperialHass: HomeAssistant = {
      config: { unit_system: { temperature: "°F" } },
      states: { "sensor.kelvin": { state: "295", attributes: { unit_of_measurement: "K" } } },
      callWS: vi.fn(async () => ({})) as unknown as HomeAssistant["callWS"],
    };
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
    const callWS = vi.fn(async () => ({})) as unknown as HomeAssistant["callWS"];
    const hass: HomeAssistant = {
      locale: { language: "de-DE" },
      callWS,
      callService: vi.fn(async () => ({})),
    };
    expect(resolveCardLang(hass)).toBe("de-DE");
    expect(resolveCardLang(hass, "en")).toBe("en");
    expect(resolveCardLangKey(hass)).toBe("de");
    expect(normalizeCardLocale("fr")).toBe("en");
    expect(tCard(COMMON_UI_I18N, "de", "retry")).toBe("Erneut versuchen");
    expect(resolveCardLabels(COMMON_UI_I18N, "en").retry).toBe("Retry");
    expect(resolveCardLabels(COMMON_UI_I18N, "de").cancel).toBe("Abbrechen");

    const unrefSpy = vi.fn();
    unrefTimer({ unref: unrefSpy });
    expect(unrefSpy).toHaveBeenCalledOnce();

    const target = new EventTarget();
    let seenEntity = "";
    target.addEventListener("hass-more-info", (ev) => {
      seenEntity = (ev as CustomEvent<{ entityId: string }>).detail.entityId;
    });
    dispatchMoreInfo(target, "");
    expect(seenEntity).toBe("");
    dispatchMoreInfo(target, "fan.meltem_living_supply");
    expect(seenEntity).toBe("fan.meltem_living_supply");

    expect(resolveNavigationPath("/meltem-ventilation/overview", "room-slave-2")).toBe(
      "/meltem-ventilation/room-slave-2",
    );
    expect(resolveNavigationPath("/meltem-ventilation", "room-slave-2")).toBe(
      "/meltem-ventilation/room-slave-2",
    );
    expect(resolveNavigationPath("", "room-slave-2")).toBe("/room-slave-2");
    expect(resolveNavigationPath("/a/b", "///abs/path")).toBe("/abs/path");
    expect(resolveNavigationPath("/a/b", "  ")).toBe("/a/b");

    const locSpy = vi.fn();
    window.addEventListener("location-changed", locSpy);
    navigateToLovelacePath("room-slave-2");
    navigateToLovelacePath(undefined);
    expect(locSpy).toHaveBeenCalledOnce();
    window.removeEventListener("location-changed", locSpy);

    await callHaService(hass, "meltem_ventilation", "set_airflow", { supply_airflow: 40 });
    await callHaService(
      hass,
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 30 },
      { device_id: "d1" },
    );
    expect(hass.callService).toHaveBeenCalledTimes(2);

    const wsOnly: HomeAssistant = {
      callWS: vi.fn(async () => ({})) as unknown as HomeAssistant["callWS"],
    };
    await callHaService(wsOnly, "switch", "turn_on", {}, { entity_id: "switch.x" });
    await callHaService(wsOnly, "switch", "turn_off");
    expect(wsOnly.callWS).toHaveBeenCalledWith({
      type: "call_service",
      domain: "switch",
      service: "turn_on",
      service_data: {},
      target: { entity_id: "switch.x" },
    });
    expect(resolveCardLang({ language: "de", callWS })).toBe("de");
    expect(resolveCardLang(null)).toBe("en");
  });
});

describe("registry, toast, strategies & lazy wrappers", () => {
  afterEach(() => {
    dismissFallbackToast();
    document.body.innerHTML = "";
  });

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
    const events: string[] = [];
    const listener = (ev: Event) => {
      events.push((ev as CustomEvent<{ message: string }>).detail.message);
    };
    window.addEventListener("hass-notification", listener);
    showToast("  ", { kind: "info" });
    expect(events).toHaveLength(0);

    showToast("Saved airflow", { kind: "success", durationMs: 50 });
    expect(events).toEqual(["Saved airflow"]);
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Saved airflow");
    vi.advanceTimersByTime(60);
    expect(document.getElementById("mv-fallback-toast")).toBeNull();

    // Pending timer dismissed cleanly by a subsequent toast and explicit dismiss.
    showToast("First", { kind: "info", durationMs: Number.NaN });
    showToast("Second", { kind: "error", durationMs: 100 });
    dismissFallbackToast();
    expect(document.getElementById("mv-fallback-toast")).toBeNull();

    // Disconnected host still forwards to window; connected host avoids duplicate window dispatch.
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

    window.removeEventListener("hass-notification", listener);
    vi.useRealTimers();
  });

  it("generates dashboard, view, and section strategies over WebSocket", async () => {
    const callWS = vi.fn(async (msg: Record<string, unknown>) => ({ echo: msg, views: [] }));
    const hass: HomeAssistant = {
      language: "de",
      callWS: callWS as unknown as HomeAssistant["callWS"],
    };

    const dashPlain = await MeltemDashboardStrategy.generate(undefined, hass);
    expect(dashPlain.title).toBeUndefined();
    const dash = await MeltemDashboardStrategy.generate({ title: "Custom" }, hass);
    expect(dash.title).toBe("Custom");
    expect(callWS).toHaveBeenCalledWith({
      type: "meltem_ventilation/dashboard_config",
      language: "de",
    });

    const viewDefault = await MeltemViewStrategy.generate(undefined, {
      callWS: callWS as unknown as HomeAssistant["callWS"],
    });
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

  it("mounts lazy card implementations, handles hass/config updates, and recovers from chunk errors", async () => {
    registerAllLazyCards();
    expect(customElements.get("meltem-room-card")).toBeDefined();
    expect(customElements.get("meltem-house-control-card")).toBeDefined();
    expect(customElements.get("meltem-cross-ventilation-card")).toBeDefined();
    expect(customElements.get("meltem-heat-recovery-card")).toBeDefined();
    expect(customElements.get("meltem-climate-chart-card")).toBeDefined();
    expect(customElements.get("meltem-climate-matrix-card")).toBeDefined();
    expect(customElements.get("meltem-unit-settings-card")).toBeDefined();
    expect(customElements.get("meltem-filter-maintenance-card")).toBeDefined();
    expect(customElements.get("meltem-system-health-card")).toBeDefined();
    expect(customElements.get("meltem-health-maintenance-card")).toBeUndefined();

    // Exercise localized getConfigForm labels in EN and DE.
    type PickerCtor = CustomElementConstructor & {
      getStubConfig: () => Record<string, unknown>;
      getConfigForm: () => {
        schema: Array<{ name: string; selector?: Record<string, unknown> }>;
        computeLabel: (s: { name: string }) => string;
      };
    };
    const roomCtor = customElements.get("meltem-room-card") as PickerCtor;
    const houseCtor = customElements.get("meltem-house-control-card") as PickerCtor;
    const cvCtor = customElements.get("meltem-cross-ventilation-card") as PickerCtor;
    const hrvCtor = customElements.get("meltem-heat-recovery-card") as PickerCtor;
    const chartCtor = customElements.get("meltem-climate-chart-card") as PickerCtor;
    const matrixCtor = customElements.get("meltem-climate-matrix-card") as PickerCtor;
    const settingsCtor = customElements.get("meltem-unit-settings-card") as PickerCtor;
    const filterCtor = customElements.get("meltem-filter-maintenance-card") as PickerCtor;
    const healthCtor = customElements.get("meltem-system-health-card") as PickerCtor;
    expect(roomCtor.getStubConfig()).toMatchObject({
      type: "custom:meltem-room-card",
      kpi_mode: "all",
      show_profile_badge: true,
    });
    expect(houseCtor.getStubConfig().type).toBe("custom:meltem-house-control-card");
    expect(cvCtor.getStubConfig().type).toBe("custom:meltem-cross-ventilation-card");
    expect(hrvCtor.getStubConfig()).toMatchObject({
      type: "custom:meltem-heat-recovery-card",
      show_unit_badge: true,
    });
    expect(chartCtor.getStubConfig()).toMatchObject({
      type: "custom:meltem-climate-chart-card",
      show_profile_badge: true,
    });
    expect(matrixCtor.getStubConfig()).toMatchObject({
      type: "custom:meltem-climate-matrix-card",
      show_header: true,
    });
    expect(settingsCtor.getStubConfig()).toMatchObject({
      type: "custom:meltem-unit-settings-card",
      show_unit_badge: true,
      show_profile_badge: true,
    });
    expect(filterCtor.getStubConfig()).toMatchObject({
      type: "custom:meltem-filter-maintenance-card",
      show_header: true,
    });
    expect(healthCtor.getStubConfig()).toMatchObject({
      type: "custom:meltem-system-health-card",
      show_header: true,
    });
    // All unit-scoped cards use the native HA device selector scoped to fan-bearing Meltem units.
    for (const ctor of [roomCtor, hrvCtor, chartCtor, settingsCtor]) {
      const unitField = ctor.getConfigForm().schema.find((f) => f.name === "unit");
      expect(unitField?.selector).toEqual({
        device: {
          filter: { integration: "meltem_ventilation" },
          entity: { integration: "meltem_ventilation", domain: "fan" },
        },
      });
    }
    document.documentElement.lang = "en";
    expect(roomCtor.getConfigForm().computeLabel({ name: "layout" })).toBe("Card layout");
    const layoutFieldEn = roomCtor.getConfigForm().schema.find((f) => f.name === "layout");
    expect(
      (
        layoutFieldEn?.selector as {
          select?: { options?: Array<{ value: string; label: string }> };
        }
      )?.select?.options,
    ).toEqual([
      { value: "full", label: "Full" },
      { value: "compact", label: "Compact" },
      { value: "tile", label: "Tile" },
    ]);
    expect(roomCtor.getConfigForm().computeLabel({ name: "unit" })).toContain("Ventilation unit");
    expect(roomCtor.getConfigForm().computeLabel({ name: "show_profile_badge" })).toContain(
      "profile badge",
    );
    expect(houseCtor.getConfigForm().computeLabel({ name: "show_header" })).toBe(
      "Show card header",
    );
    expect(houseCtor.getConfigForm().computeLabel({ name: "room_navigation_enabled" })).toContain(
      "room subview",
    );
    expect(cvCtor.getConfigForm().computeLabel({ name: "default_airflow" })).toContain("m³/h");
    expect(hrvCtor.getConfigForm().computeLabel({ name: "unit" })).toContain("Ventilation unit");
    expect(hrvCtor.getConfigForm().computeLabel({ name: "show_unit_badge" })).toContain(
      "unit badge",
    );
    expect(chartCtor.getConfigForm().computeLabel({ name: "scope" })).toBe("Chart scope");
    const metricFieldEn = chartCtor.getConfigForm().schema.find((f) => f.name === "default_metric");
    expect(
      (
        metricFieldEn?.selector as {
          select?: { options?: Array<{ value: string; label: string }> };
        }
      )?.select?.options?.some((o) => o.value === "thermal"),
    ).toBe(true);
    expect(matrixCtor.getConfigForm().computeLabel({ name: "room_navigation_enabled" })).toContain(
      "room subview",
    );
    expect(settingsCtor.getConfigForm().computeLabel({ name: "unit" })).toContain(
      "Ventilation unit",
    );
    expect(settingsCtor.getConfigForm().computeLabel({ name: "show_unit_badge" })).toContain(
      "unit badge",
    );
    expect(filterCtor.getConfigForm().computeLabel({ name: "room_navigation_enabled" })).toContain(
      "room subview",
    );
    expect(
      healthCtor.getConfigForm().computeLabel({ name: "default_expand_diagnostics" }),
    ).toContain("cumulative");
    // Home Assistant shell locale overrides document.documentElement.lang.
    const haShell = document.createElement("home-assistant") as HTMLElement & {
      hass?: { locale?: { language?: string } };
    };
    haShell.hass = { locale: { language: "de-DE" } };
    document.body.appendChild(haShell);
    expect(roomCtor.getConfigForm().computeLabel({ name: "layout" })).toBe("Karten-Layout");
    haShell.remove();

    document.documentElement.lang = "de";
    expect(roomCtor.getConfigForm().computeLabel({ name: "layout" })).toBe("Karten-Layout");
    const layoutFieldDe = roomCtor.getConfigForm().schema.find((f) => f.name === "layout");
    expect(
      (
        layoutFieldDe?.selector as {
          select?: { options?: Array<{ value: string; label: string }> };
        }
      )?.select?.options,
    ).toEqual([
      { value: "full", label: "Vollständig" },
      { value: "compact", label: "Kompakt" },
      { value: "tile", label: "Kachel" },
    ]);
    expect(roomCtor.getConfigForm().computeLabel({ name: "unit" })).toContain("Lüftungsgerät");
    expect(roomCtor.getConfigForm().computeLabel({ name: "show_profile_badge" })).toContain(
      "Geräteprofil-Badge",
    );
    expect(roomCtor.getConfigForm().computeLabel({ name: "unknown_key" })).toBe("unknown_key");
    expect(houseCtor.getConfigForm().computeLabel({ name: "show_header" })).toBe(
      "Kartenkopf anzeigen",
    );
    expect(cvCtor.getConfigForm().computeLabel({ name: "default_balance_airflow" })).toContain(
      "ausgleichen",
    );
    expect(hrvCtor.getConfigForm().computeLabel({ name: "show_header" })).toBe(
      "Kartenkopf anzeigen",
    );
    expect(hrvCtor.getConfigForm().computeLabel({ name: "show_unit_badge" })).toContain(
      "Geräte-Badge",
    );
    expect(chartCtor.getConfigForm().computeLabel({ name: "scope" })).toBe("Diagramm-Bereich");
    expect(matrixCtor.getConfigForm().computeLabel({ name: "room_navigation_enabled" })).toContain(
      "Raum-Detailansichts-Links",
    );
    expect(settingsCtor.getConfigForm().computeLabel({ name: "show_header" })).toBe(
      "Kartenkopf anzeigen",
    );
    expect(settingsCtor.getConfigForm().computeLabel({ name: "show_unit_badge" })).toContain(
      "Geräte-Badge",
    );
    expect(settingsCtor.getConfigForm().computeLabel({ name: "default_expand_curves" })).toContain(
      "Regelkurven",
    );
    expect(filterCtor.getConfigForm().computeLabel({ name: "room_navigation_enabled" })).toContain(
      "Raum-Detailansichts-Links",
    );
    expect(
      healthCtor.getConfigForm().computeLabel({ name: "default_expand_diagnostics" }),
    ).toContain("Diagnosezähler");
    document.documentElement.lang = "en";

    // Pre-hydration getCardSize & getGridOptions parity for meltem-room-card layouts.
    const roomSizeEl = document.createElement("meltem-room-card") as HTMLElement & {
      setConfig: (c: Record<string, unknown>) => void;
      getCardSize: () => number;
      getGridOptions: () => Record<string, unknown>;
    };
    roomSizeEl.setConfig({ unit: "slave_2", layout: "full" });
    expect(roomSizeEl.getCardSize()).toBe(4);
    expect(roomSizeEl.getGridOptions()).toEqual({ columns: "full", rows: "auto" });
    roomSizeEl.setConfig({ unit: "slave_2", layout: "compact" });
    expect(roomSizeEl.getCardSize()).toBe(3);
    expect(roomSizeEl.getGridOptions()).toEqual({ columns: "full", rows: "auto" });
    roomSizeEl.setConfig({ unit: "slave_2", layout: "tile" });
    expect(roomSizeEl.getCardSize()).toBe(2);
    expect(roomSizeEl.getGridOptions()).toEqual({ columns: 6, min_columns: 6, rows: "auto" });

    // Pre-hydration getCardSize returns 3 (collapsed) or 6 (expanded) for unit settings.
    const settingsSizeEl = document.createElement("meltem-unit-settings-card") as HTMLElement & {
      setConfig: (c: Record<string, unknown>) => void;
      getCardSize: () => number;
    };
    settingsSizeEl.setConfig({ unit: "slave_2" });
    expect(settingsSizeEl.getCardSize()).toBe(3);
    settingsSizeEl.setConfig({ unit: "slave_2", default_expand_curves: true });
    expect(settingsSizeEl.getCardSize()).toBe(6);

    // Pre-hydration getCardSize returns 3 for Filter Maintenance and 5 for System Health.
    const filterSizeEl = document.createElement("meltem-filter-maintenance-card") as HTMLElement & {
      setConfig: (c: Record<string, unknown>) => void;
      getCardSize: () => number;
    };
    filterSizeEl.setConfig({ show_header: true });
    expect(filterSizeEl.getCardSize()).toBe(3);
    const matrixSizeEl = document.createElement("meltem-climate-matrix-card") as HTMLElement & {
      setConfig: (c: Record<string, unknown>) => void;
      getCardSize: () => number;
    };
    matrixSizeEl.setConfig({ show_header: true });
    expect(matrixSizeEl.getCardSize()).toBe(3);
    const healthSizeEl = document.createElement("meltem-system-health-card") as HTMLElement & {
      setConfig: (c: Record<string, unknown>) => void;
      getCardSize: () => number;
    };
    healthSizeEl.setConfig({ show_header: true });
    expect(healthSizeEl.getCardSize()).toBe(5);

    // Mount all real lazy card shells to verify dynamic chunk loaders register their -impl tags.
    const lazyRoom = document.createElement("meltem-room-card");
    const lazyHouse = document.createElement("meltem-house-control-card");
    const lazyCv = document.createElement("meltem-cross-ventilation-card");
    const lazyHrv = document.createElement("meltem-heat-recovery-card");
    const lazyChart = document.createElement("meltem-climate-chart-card");
    const lazyMatrix = document.createElement("meltem-climate-matrix-card");
    const lazySettings = document.createElement("meltem-unit-settings-card");
    const lazyFilter = document.createElement("meltem-filter-maintenance-card");
    const lazyHealth = document.createElement("meltem-system-health-card");
    document.body.append(
      lazyRoom,
      lazyHouse,
      lazyCv,
      lazyHrv,
      lazyChart,
      lazyMatrix,
      lazySettings,
      lazyFilter,
      lazyHealth,
    );
    await vi.waitFor(() => {
      expect(lazyRoom.querySelector("meltem-room-card-impl")).not.toBeNull();
      expect(lazyHouse.querySelector("meltem-house-control-card-impl")).not.toBeNull();
      expect(lazyCv.querySelector("meltem-cross-ventilation-card-impl")).not.toBeNull();
      expect(lazyHrv.querySelector("meltem-heat-recovery-card-impl")).not.toBeNull();
      expect(lazyChart.querySelector("meltem-climate-chart-card-impl")).not.toBeNull();
      expect(lazyMatrix.querySelector("meltem-climate-matrix-card-impl")).not.toBeNull();
      expect(lazySettings.querySelector("meltem-unit-settings-card-impl")).not.toBeNull();
      expect(lazyFilter.querySelector("meltem-filter-maintenance-card-impl")).not.toBeNull();
      expect(lazyHealth.querySelector("meltem-system-health-card-impl")).not.toBeNull();
    });
    lazyRoom.remove();
    lazyHouse.remove();
    lazyCv.remove();
    lazyHrv.remove();
    lazyChart.remove();
    lazyMatrix.remove();
    lazySettings.remove();
    lazyFilter.remove();
    lazyHealth.remove();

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

    const hass: HomeAssistant = {
      callWS: vi.fn(async () => ({})) as unknown as HomeAssistant["callWS"],
    };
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
    el.remove();

    // Direct createLazyCardClass without configForm and disconnecting mid-load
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

  it("minifies Lit css/html templates without corrupting calc, url, regex, or pre", () => {
    const src = `
      const re = /foo\\s+bar/gi;
      const s = css\`
        /* comment */
        .a { width: calc(100% - 12px); background: url("data:image/svg+xml,a b"); }
      \`;
      const t = html\`
        <div>
          <pre>  keep   spaces  </pre>
          <span>\${re.source}</span>
        </div>
      \`;
    `;
    const out = minifyLitTemplates(src);
    expect(out).toContain("calc(100% - 12px)");
    expect(out).toContain('url("data:image/svg+xml,a b")');
    expect(out).toContain("<pre>  keep   spaces  </pre>");
    expect(out).not.toContain("/* comment */");
  });
});
