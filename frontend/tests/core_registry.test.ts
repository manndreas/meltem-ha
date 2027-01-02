import { describe, expect, it, vi } from "vitest";

import { MeltemClimateChartCard } from "../src/cards/climate_chart/climate-chart-card.ts";
import { MeltemClimateMatrixCard } from "../src/cards/climate_matrix/climate-matrix-card.ts";
import { MeltemCrossVentilationCard } from "../src/cards/cross_vent/cross-vent-card.ts";
import { MeltemDeviceConfigHubCard } from "../src/cards/device_config_hub/device-config-hub-card.ts";
import { MeltemFilterMaintenanceCard } from "../src/cards/filters/filter-maintenance-card.ts";
import { MeltemHouseControlCard } from "../src/cards/house/house-card.ts";
import { MeltemHeatRecoveryCard } from "../src/cards/hrv/hrv-card.ts";
import { type LazyCardConstructor, registerAllLazyCards } from "../src/cards/lazy_wrappers.ts";
import {
  CARD_METAS,
  type CardConfigForm,
  cardMeta,
  findCardMeta,
  resolveCardSize,
  resolveGridOptions,
} from "../src/cards/meta.ts";
import { MeltemRoomCard } from "../src/cards/room/room-card.ts";
import { MeltemScheduleCard } from "../src/cards/schedule/schedule-card.ts";
import { MeltemSystemHealthCard } from "../src/cards/system_health/system-health-card.ts";
import { MeltemUnitSettingsCard } from "../src/cards/unit_settings/unit-settings-card.ts";
import { defineElementOnce, registerCustomCard } from "../src/registry.ts";
import {
  MeltemDashboardStrategy,
  MeltemSectionStrategy,
  MeltemViewStrategy,
  sanitizeMarkdownErrorText,
} from "../src/strategy.ts";
import {
  dismissFallbackToast,
  type HassNotificationDetail,
  MAX_TOAST_DURATION_MS,
  showToast,
  type ToastOptions,
} from "../src/toast.ts";
import type { HomeAssistant } from "../src/types.ts";
import type { HomeAssistantShellEl, SizedLazyElement } from "./helpers/core.ts";
import { captureEvents, makeMockHass, mockCallWS } from "./helpers/hass.ts";

type CardWithFormCtor = {
  getStubConfig(): Record<string, unknown>;
  getConfigForm?: () => CardConfigForm | Record<string, unknown>;
};

type DirectCardCtor = CardWithFormCtor &
  (new () => HTMLElement & {
    getCardSize(): number;
    getGridOptions(): Record<string, unknown>;
  });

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

describe("registry, toast, strategies & card metadata", () => {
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
      // or inserts nullish / malformed / duplicate entries into the shared array.
      const readCustomCards = () => window.customCards;
      (window as unknown as { customCards: unknown }).customCards = { broken: true };
      registerCustomCard(card);
      expect(readCustomCards()).toEqual([card]);
      expect(readCustomCards()?.[0]).not.toBe(card);

      // Shallow copy preserves live getters (such as localized card metadata) while isolating caller mutations.
      let dynamicName = "Dynamic EN";
      const getterCard = {
        type: "meltem-getter-card",
        get name() {
          return dynamicName;
        },
        description: "Desc",
      };
      registerCustomCard(getterCard);
      const registeredGetter = readCustomCards()?.find((c) => c.type === "meltem-getter-card");
      expect(registeredGetter).not.toBe(getterCard);
      expect(registeredGetter?.name).toBe("Dynamic EN");
      dynamicName = "Dynamic DE";
      expect(registeredGetter?.name).toBe("Dynamic DE");

      // Ignores blank card types and prunes duplicate entries with the same type.
      const countBeforeBlank = readCustomCards()?.length ?? 0;
      registerCustomCard({ type: "   ", name: "Blank", description: "Blank" });
      expect(readCustomCards()).toHaveLength(countBeforeBlank);

      const mixedEntries = [null, undefined, {}, card, { ...card }] as unknown as NonNullable<
        typeof window.customCards
      >;
      window.customCards = mixedEntries;
      registerCustomCard(card);
      registerCustomCard(card2);
      expect(window.customCards).toBe(mixedEntries);
      expect(window.customCards).toHaveLength(5);
      expect(window.customCards[4]).toEqual(card2);
      expect(window.customCards[4]).not.toBe(card2);

      // Defensively skips malformed customElements globals without throwing.
      vi.stubGlobal("customElements", { get: "not-a-fn", define: null });
      try {
        expect(() =>
          defineElementOnce("mv-corrupt-registry", class extends HTMLElement {}),
        ).not.toThrow();
      } finally {
        vi.unstubAllGlobals();
      }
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

    // 32-bit timer clamp, invalid kind fallback, DE/EN aria-labels, and re-entrancy guard.
    vi.useFakeTimers();
    const clampTimeoutSpy = vi.spyOn(globalThis, "setTimeout");
    try {
      showToast("Clamped German", {
        durationMs: 3_000_000_000,
        kind: "bogus" as unknown as ToastOptions["kind"],
        lang: "de",
      });
      const clampedToast = document.getElementById("mv-fallback-toast");
      const liveRegion = document.getElementById("mv-fallback-toast-live");
      expect(clampedToast?.className).toContain("is-info");
      expect(liveRegion?.getAttribute("aria-label")).toBe("Benachrichtigungen");
      expect(
        clampedToast?.querySelector(".mv-fallback-toast-close")?.getAttribute("aria-label"),
      ).toBe("Schließen");
      expect(clampTimeoutSpy).toHaveBeenLastCalledWith(expect.any(Function), MAX_TOAST_DURATION_MS);

      // Explicit English label overrides German documentElement.lang.
      const prevDocLang = document.documentElement.lang;
      document.documentElement.lang = "de";
      try {
        showToast("English toast", { lang: "en", durationMs: 0 });
        expect(liveRegion?.getAttribute("aria-label")).toBe("Notifications");
        expect(
          document
            .querySelector("#mv-fallback-toast .mv-fallback-toast-close")
            ?.getAttribute("aria-label"),
        ).toBe("Close");

        // Fallback picks up German from document.documentElement.lang when opts.lang is omitted.
        showToast("Doc German", { durationMs: 0 });
        expect(liveRegion?.getAttribute("aria-label")).toBe("Benachrichtigungen");
      } finally {
        document.documentElement.lang = prevDocLang;
      }

      // Re-entrant showToast inside a hass-notification listener wins over the outer call.
      let reentered = false;
      const reentrantListener = (): void => {
        if (!reentered) {
          reentered = true;
          showToast("Inner wins", { durationMs: 0 });
        }
      };
      window.addEventListener("hass-notification", reentrantListener);
      try {
        showToast("Outer loses", { durationMs: 0 });
        expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Inner wins");
      } finally {
        window.removeEventListener("hass-notification", reentrantListener);
      }
      dismissFallbackToast();
    } finally {
      clampTimeoutSpy.mockRestore();
      vi.useRealTimers();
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
        views: [{ type: "sections", title: "Overview", sections: [] }],
        sections: [{ type: "grid", cards: [] }],
        cards: [{ type: "markdown", content: "ok" }],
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
      5,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
      "2" as unknown as number,
    ]) {
      const res = await MeltemSectionStrategy.generate({ column_span: invalidSpan }, hass);
      expect(res.column_span).toBeUndefined();
    }
    const secFour = await MeltemSectionStrategy.generate({ column_span: 4 }, hass);
    expect(secFour.column_span).toBe(4);
    const secNull = await MeltemSectionStrategy.generate(null, hass);
    expect(secNull.column_span).toBeUndefined();

    // Backend out-of-range column_span is stripped cleanly.
    const badBackendSpanSec = await MeltemSectionStrategy.generate(
      undefined,
      makeMockHass({
        callWS: mockCallWS(async () => ({ cards: [], column_span: 9 })),
      }),
    );
    expect(badBackendSpanSec.column_span).toBeUndefined();

    // Error resilience: missing callWS, WS errors, and malformed payloads return localized DE/EN fallback configs.
    const dashNoWsEn = await MeltemDashboardStrategy.generate(
      { title: "My Meltem", language: "en" },
      null as unknown as HomeAssistant,
    );
    expect(dashNoWsEn.title).toBe("My Meltem");
    const dashNoWsViews = dashNoWsEn.views as Array<{
      sections: Array<{ cards: Array<{ content: string }> }>;
    }>;
    expect(dashNoWsViews).toHaveLength(1);
    expect(dashNoWsViews[0].sections[0].cards[0].content).toContain(
      "Dashboard could not be loaded.",
    );
    expect(dashNoWsViews[0].sections[0].cards[0].content).toContain("WebSocket API is unavailable");

    const viewNoWsDe = await MeltemViewStrategy.generate(
      { language: "de", path: "overview", icon: "mdi:fan" },
      {} as unknown as HomeAssistant,
    );
    expect(viewNoWsDe.title).toBe("Meltem Lüftung");
    expect(viewNoWsDe.path).toBe("overview");
    expect(viewNoWsDe.icon).toBe("mdi:fan");
    const viewNoWsSections = viewNoWsDe.sections as Array<{ cards: Array<{ content: string }> }>;
    expect(viewNoWsSections[0].cards[0].content).toContain("Ansicht konnte nicht geladen werden.");
    expect(viewNoWsSections[0].cards[0].content).toContain("WebSocket-API ist nicht verfügbar");

    // WS error with Jinja2, HTML, Markdown, and auto-link payloads is escaped inside Markdown fallback card.
    const maliciousErr = new Error(
      "Bad {{ states('sensor.secret') }} {% set x=1 %} {# c #} <img src=x> [a](https://evil.test) www.evil.test",
    );
    const secErrDe = await MeltemSectionStrategy.generate(
      { language: "de", column_span: 2 },
      makeMockHass({
        callWS: mockCallWS(async () => {
          throw maliciousErr;
        }),
      }),
    );
    expect(secErrDe.column_span).toBe(2);
    const secErrCards = secErrDe.cards as Array<{ type: string; content: string }>;
    expect(secErrCards[0].type).toBe("markdown");
    expect(secErrCards[0].content).toContain("Abschnitt konnte nicht geladen werden.");
    expect(secErrCards[0].content).not.toContain("{{");
    expect(secErrCards[0].content).not.toContain("{%");
    expect(secErrCards[0].content).not.toContain("{#");
    expect(secErrCards[0].content).not.toContain("<img");
    expect(secErrCards[0].content).not.toContain("https://");
    expect(secErrCards[0].content).not.toContain("www.evil.test");
    expect(secErrCards[0].content).toContain("&#123;&#123;");
    expect(secErrCards[0].content).toContain("&#123;&#37;");
    expect(secErrCards[0].content).toContain("&#123;&#35;");

    // sanitizeMarkdownErrorText collapses control chars, truncates overlong lines, and falls back when empty.
    expect(sanitizeMarkdownErrorText("  \u0000\n\t  ", "Fallback")).toBe("Fallback");
    const longSanitized = sanitizeMarkdownErrorText("a".repeat(300), "Fallback");
    expect(longSanitized.endsWith("…")).toBe(true);
    expect(longSanitized.length).toBeLessThanOrEqual(241);

    // Malformed payloads (non-object, empty/invalid views, missing sections/cards) yield fallback views/sections.
    for (const badPayload of [
      null,
      "not-an-object",
      ["unexpected"],
      { title: "Bad", views: [] },
      { title: "Bad", views: [null] },
      { title: "Bad" },
    ]) {
      const fallbackDash = await MeltemDashboardStrategy.generate(
        { language: "en" },
        makeMockHass({ callWS: mockCallWS(async () => badPayload) }),
      );
      const fbViews = fallbackDash.views as Array<{
        sections: Array<{ cards: Array<{ content: string }> }>;
      }>;
      expect(fbViews).toHaveLength(1);
      expect(fbViews[0].sections[0].cards[0].content).toContain("invalid configuration");
    }

    const fallbackViewDe = await MeltemViewStrategy.generate(
      { language: "de" },
      makeMockHass({ callWS: mockCallWS(async () => ({ title: "Broken View" })) }),
    );
    expect(fallbackViewDe.title).toBe("Broken View");
    expect(
      (fallbackViewDe.sections as Array<{ cards: Array<{ content: string }> }>)[0].cards[0].content,
    ).toContain("Ungültige Konfiguration");

    const fallbackSecEn = await MeltemSectionStrategy.generate(
      { language: "en" },
      makeMockHass({ callWS: mockCallWS(async () => ({ type: "grid" })) }),
    );
    expect((fallbackSecEn.cards as Array<{ content: string }>)[0].content).toContain(
      "invalid configuration",
    );
  });

  it("verifies static metadata, config forms (EN/DE), and default sizes across all 11 cards", () => {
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
        defaultSize: 5,
        enLabel: ["unit", "Ventilation unit"],
        deLabel: ["default_expand_curves", "Regelkurven"],
      },
      {
        tag: "meltem-schedule-card",
        directClass: MeltemScheduleCard,
        unitScoped: true,
        stubMatch: {
          type: "custom:meltem-schedule-card",
          show_header: true,
          show_unit_badge: true,
        },
        defaultSize: 5,
        enLabel: ["sync_selected_unit", "hub card"],
        deLabel: ["sync_selected_unit", "Übersichtskarte"],
      },
      {
        tag: "meltem-device-config-hub-card",
        directClass: MeltemDeviceConfigHubCard,
        stubMatch: {
          type: "custom:meltem-device-config-hub-card",
          show_header: true,
        },
        defaultSize: 5,
        enLabel: ["room_navigation_enabled", "room view"],
        deLabel: ["room_navigation_enabled", "Links zu Raumansichten"],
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
    expect(settingsLazy.getCardSize()).toBe(5);
    settingsLazy.setConfig({ unit: "slave_2", default_expand_curves: true });
    expect(settingsLazy.getCardSize()).toBe(6);
  });

  it("enforces metadata immutability, bilingual helpers, cardName resolution, and config guards", () => {
    expect(CARD_METAS).toHaveLength(12);
    expect(Object.isFrozen(CARD_METAS)).toBe(true);
    expect(new Set(CARD_METAS.map((m) => m.tagName)).size).toBe(12);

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
    const integrationSettingsForm = formOf("meltem-integration-settings-card");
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
    expect(healthForm.computeLabel({ name: "device_config_path" })).toContain("Device settings");
    expect(healthForm.computeHelper({ name: "device_config_path" })).toContain("device-config");
    expect(integrationSettingsForm.computeLabel({ name: "show_support_links" })).toBe(
      "Show project support links",
    );
    expect(integrationSettingsForm.computeHelper({ name: "show_support_links" })).toBe(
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
    expect(healthForm.computeLabel({ name: "device_config_path" })).toContain(
      "Geräteeinstellungen",
    );
    expect(healthForm.computeHelper({ name: "device_config_path" })).toContain("device-config");
    expect(integrationSettingsForm.computeLabel({ name: "show_support_links" })).toBe(
      "Projekt-Unterstützungslinks anzeigen",
    );
    expect(integrationSettingsForm.computeHelper({ name: "show_support_links" })).toBe(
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
});
