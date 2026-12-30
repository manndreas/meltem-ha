import { describe, expect, it, vi } from "vitest";

import {
  createLazyCardClass,
  type LazyCardConstructor,
  type LovelaceCardElement,
  registerAllLazyCards,
  registerLazyCard,
} from "../src/cards/lazy_wrappers.ts";
import { CARD_METAS } from "../src/cards/meta.ts";
import { defineElementOnce } from "../src/registry.ts";
import type { HomeAssistant } from "../src/types.ts";
import type { SizedLazyElement } from "./helpers/core.ts";
import { createDeferred, makeMockHass } from "./helpers/hass.ts";

describe("lazy card wrappers & index.ts", () => {
  it("hydrates all 11 lazy card shells into their -impl elements on mount", async () => {
    registerAllLazyCards();
    const tags = CARD_METAS.map((m) => m.tagName);
    expect(tags).toHaveLength(11);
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
    expect(retryBtn?.getAttribute("aria-label")).toBe("Erneut versuchen: Lazy Test");
    expect(el.querySelector("style")?.textContent).toContain(".mv-lazy-retry:focus-visible");
    expect(el.getAttribute("aria-busy")).toBeNull();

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

    // Explicit inline display and minHeight styles are preserved on connect; default shell reserves CLS-safe minHeight.
    el1.style.display = "flex";
    el1.style.minHeight = "220px";
    document.body.appendChild(el1);
    expect(el1.style.display).toBe("flex");
    expect(el1.style.minHeight).toBe("220px");
    expect(el1.getAttribute("aria-busy")).toBe("true");
    expect(loadCalls).toBe(1);

    // Updates arriving mid-load coalesce and do not re-trigger spec.load().
    el1.setConfig({ unit: "u3" });
    el1.hass = hassFr;
    expect(loadCalls).toBe(1);

    // A second instance mounting mid-load shares the single in-flight pendingLoad promise and reserves CLS-safe minHeight.
    const el2 = document.createElement(tag) as SizedLazyElement;
    document.body.appendChild(el2);
    expect(el2.style.display).toBe("block");
    expect(el2.style.minHeight).toBe("88px");
    expect(el2.getAttribute("aria-busy")).toBe("true");
    expect(loadCalls).toBe(1);

    chunkLoad.resolve(InstrumentedCard);
    await vi.waitFor(
      () => {
        expect(el1.querySelector(`${tag}-impl`)).not.toBeNull();
        expect(el2.querySelector(`${tag}-impl`)).not.toBeNull();
      },
      { interval: 5 },
    );
    expect(el1.style.minHeight).toBe("220px");
    expect(el1.getAttribute("aria-busy")).toBeNull();
    expect(el2.style.minHeight).toBe("");
    expect(el2.getAttribute("aria-busy")).toBeNull();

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

    // 2. Retry button sets aria-disabled + aria-busy (preserving focus) while retry is in flight, ignores double-click, and restores focus on repeat failure.
    const slowRetry = createDeferred<CustomElementConstructor>();
    nextOutcome = () => slowRetry.promise;
    const firstRetryBtn = el.querySelector<HTMLButtonElement>(".mv-lazy-retry");
    expect(firstRetryBtn).not.toBeNull();
    if (!firstRetryBtn) return;
    expect(firstRetryBtn.getAttribute("aria-label")).toBe("Retry: Meltem <script>EN</script>");
    firstRetryBtn.focus();
    expect(document.activeElement).toBe(firstRetryBtn);
    firstRetryBtn.click();
    expect(firstRetryBtn.disabled).toBe(false);
    expect(firstRetryBtn.getAttribute("aria-disabled")).toBe("true");
    expect(firstRetryBtn.getAttribute("aria-busy")).toBe("true");
    expect(el.getAttribute("aria-busy")).toBe("true");
    expect(document.activeElement).toBe(firstRetryBtn);
    // Second click while aria-disabled is a safe no-op.
    firstRetryBtn.click();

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
    expect(secondRetryBtn?.getAttribute("aria-disabled")).toBeNull();
    expect(el.getAttribute("aria-busy")).toBeNull();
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
        lang: "de",
        outcome: async () => Promise.reject({ code: "timeout" }),
        expected: ": Zeitüberschreitung der Anfrage",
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

    // 4. Clicking a retained detached Retry button is a safe no-op; blank cardName falls back to tagName.
    const retainedBtn = el.querySelector<HTMLButtonElement>(".mv-lazy-retry");
    expect(retainedBtn).not.toBeNull();
    el.remove();
    retainedBtn?.click();
    expect(retainedBtn?.getAttribute("aria-disabled")).toBeNull();

    const blankNameTag = "mv-test-lazy-blank-name";
    const blankDeferred = createDeferred<CustomElementConstructor>();
    registerLazyCard({
      tagName: blankNameTag,
      card: { type: blankNameTag, name: "   ", description: "Blank" },
      stubConfig: () => ({}),
      cardSize: (cfg) => (cfg?.compact ? 1 : 3),
      gridOptions: {},
      load: () => blankDeferred.promise,
    });
    const blankEl = document.createElement(blankNameTag) as LovelaceCardElement;
    document.body.appendChild(blankEl);
    expect(blankEl.style.minHeight).toBe("132px");
    blankEl.setConfig({ compact: true });
    expect(blankEl.style.minHeight).toBe("56px");
    blankDeferred.reject(new Error("boom"));
    await vi.waitFor(() => {
      expect(blankEl.querySelector(".mv-lazy-retry")).not.toBeNull();
    });
    expect(blankEl.style.minHeight).toBe("");
    expect(blankEl.querySelector(".mv-lazy-retry")?.getAttribute("aria-label")).toBe(
      `Retry: ${blankNameTag}`,
    );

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

      // 1. Fresh evaluation registers all 3 Lovelace strategies before all 11 lazy card shells.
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
