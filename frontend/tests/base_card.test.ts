import { html, type TemplateResult } from "lit";
import { describe, expect, it, vi } from "vitest";

import {
  asConfigRecord,
  type ConfigResetAction,
  cleanConfigString,
  cleanOptionalBoolean,
  MeltemWidgetCard,
  type WidgetCardBaseConfig,
  type WidgetPayloadWithLanguage,
} from "../src/cards/base_card.ts";
import { createLazyCardClass } from "../src/cards/lazy_wrappers.ts";
import { cardMeta } from "../src/cards/meta.ts";
import { defineElementOnce } from "../src/registry.ts";
import type { HomeAssistant } from "../src/types.ts";
import {
  createDeferred,
  makeMockHass,
  makeSubHass,
  mockCallWS,
  mountCard,
  settle,
} from "./helpers/hass.ts";

interface MinimalConfig extends WidgetCardBaseConfig {
  readonly show_header?: boolean;
}

interface TestPayload extends WidgetPayloadWithLanguage {
  readonly value: string;
}

class MinimalWidgetCard extends MeltemWidgetCard<MinimalConfig, TestPayload> {
  protected static override _meta = cardMeta("meltem-filter-maintenance-card");

  constructor() {
    super({
      subscribeType: "meltem_ventilation/subscribe_minimal",
      fallbackType: "meltem_ventilation/minimal",
      initialConfig: {},
    });
  }

  protected override _normalizeConfig(raw: Record<string, unknown>): MinimalConfig {
    return {
      type: cleanConfigString(raw.type),
      show_header: cleanOptionalBoolean(raw.show_header),
      language: cleanConfigString(raw.language),
    };
  }

  public currentLang(): string {
    return this._lang();
  }

  public currentConfig(): MinimalConfig {
    return this._config;
  }

  public hasConfig(): boolean {
    return this._hasConfig;
  }

  protected override render(): TemplateResult {
    return html`
      <div class="header-flag">${String(this._config.show_header ?? true)}</div>
      <div class="lang">${this._lang()}</div>
      <div class="val">${this._widget.data?.value ?? "empty"}</div>
    `;
  }
}

interface CustomConfig extends WidgetCardBaseConfig {
  readonly unit?: string;
  readonly layout?: "full" | "compact" | "tile";
}

class CustomHooksWidgetCard extends MeltemWidgetCard<CustomConfig, TestPayload> {
  protected static override _meta = cardMeta("meltem-room-card");

  static override properties = {
    _localCount: { state: true },
  };

  declare private _localCount: number;

  public configChanges: Array<{
    readonly prev: CustomConfig;
    readonly next: CustomConfig;
    readonly hadConfig: boolean;
    readonly configAlreadyUpdated: boolean;
  }> = [];

  public hassChanges: Array<{
    readonly prev: HomeAssistant | null | undefined;
    readonly next: HomeAssistant | null | undefined;
  }> = [];

  public payloadHookCalls: TestPayload[] = [];
  public lifecycleTrace: string[] = [];
  public customParamsCalls = 0;
  public customWatchKey = "k1";
  public customWatchCalls = 0;
  public customSig: ((hass: HomeAssistant | null | undefined) => string | null) | null = (hass) =>
    hass?.config?.unit_system?.temperature ?? null;

  constructor() {
    super({
      subscribeType: "meltem_ventilation/subscribe_custom",
      fallbackType: "meltem_ventilation/custom",
      initialConfig: {},
    });
    this._localCount = 0;
  }

  protected override _wsParams(): Record<string, unknown> {
    this.customParamsCalls += 1;
    this.lifecycleTrace.push(`wsParams:${this._config.unit ?? ""}`);
    return {
      language: this._config.language ?? this._widget.hass?.language ?? "en",
      ...(this._config.unit ? { unit: this._config.unit } : {}),
    };
  }

  protected override _watchKey(): string {
    this.customWatchCalls += 1;
    return this.customWatchKey;
  }

  public bumpLocalCount(): void {
    this._localCount += 1;
  }

  public get data(): TestPayload | null {
    return this._widget.data;
  }

  public rejectRawInput = false;
  public lastRawInput: unknown = undefined;

  protected override _normalizeConfig(
    raw: Record<string, unknown>,
    rawInput?: unknown,
  ): CustomConfig {
    this.lastRawInput = rawInput;
    if (this.rejectRawInput && (rawInput === null || typeof rawInput !== "object")) {
      throw new Error("Invalid configuration");
    }
    const layout =
      raw.layout === "full" || raw.layout === "compact" || raw.layout === "tile"
        ? raw.layout
        : undefined;
    return {
      type: cleanConfigString(raw.type),
      unit: cleanConfigString(raw.unit),
      layout,
      language: cleanConfigString(raw.language),
    };
  }

  protected override _cardSizeOptions(): { readonly layout?: string } {
    return { layout: this._config.layout ?? "full" };
  }

  protected override _configResetAction(
    prevConfig: CustomConfig,
    nextConfig: CustomConfig,
    hadConfig: boolean,
  ): ConfigResetAction {
    if (nextConfig.unit !== prevConfig.unit) {
      return "clear";
    }
    return super._configResetAction(prevConfig, nextConfig, hadConfig);
  }

  protected override _onConfigChanged(
    prevConfig: CustomConfig,
    nextConfig: CustomConfig,
    hadConfig: boolean,
  ): void {
    this.lifecycleTrace.push(`onConfigChanged:${nextConfig.unit ?? ""}`);
    this.configChanges.push({
      prev: prevConfig,
      next: nextConfig,
      hadConfig,
      configAlreadyUpdated: this._config === nextConfig && this._hasConfig,
    });
  }

  protected override _onPayload(payload: TestPayload): void {
    this.lifecycleTrace.push(`onPayload:${payload.value}`);
    this.payloadHookCalls.push(payload);
  }

  protected override _hassReactivitySignature(
    hass: HomeAssistant | null | undefined,
  ): string | null {
    return this.customSig ? this.customSig(hass) : null;
  }

  protected override _onHassChanged(
    prevHass: HomeAssistant | null | undefined,
    nextHass: HomeAssistant | null | undefined,
  ): void {
    this.hassChanges.push({ prev: prevHass, next: nextHass });
  }

  protected override render(): TemplateResult {
    return html`
      <div class="unit">${this._config.unit ?? "default"}</div>
      <div class="count">${this._localCount}</div>
      <div class="val">${this._widget.data?.value ?? "empty"}</div>
    `;
  }
}

const MINIMAL_TAG = "mv-test-minimal-widget-card";
const CUSTOM_TAG = "mv-test-custom-widget-card";

defineElementOnce(MINIMAL_TAG, MinimalWidgetCard);
defineElementOnce(CUSTOM_TAG, CustomHooksWidgetCard);

describe("base_card config parsing helpers", () => {
  it("normalizes plain objects, trimmed strings, and optional booleans safely", () => {
    const obj = { show_header: true, language: "de" };
    expect(asConfigRecord(obj)).toBe(obj);
    expect(asConfigRecord(null)).toEqual({});
    expect(asConfigRecord(undefined)).toEqual({});
    expect(asConfigRecord([])).toEqual({});
    expect(asConfigRecord(["x"])).toEqual({});
    expect(asConfigRecord("text")).toEqual({});
    expect(asConfigRecord(42)).toEqual({});
    expect(asConfigRecord(false)).toEqual({});

    expect(cleanConfigString("  de  ")).toBe("de");
    expect(cleanConfigString("custom:meltem-room-card")).toBe("custom:meltem-room-card");
    expect(cleanConfigString("")).toBeUndefined();
    expect(cleanConfigString("   \t\n ")).toBeUndefined();
    expect(cleanConfigString(null)).toBeUndefined();
    expect(cleanConfigString(undefined)).toBeUndefined();
    expect(cleanConfigString(123)).toBeUndefined();
    expect(cleanConfigString(true)).toBeUndefined();
    expect(cleanConfigString({})).toBeUndefined();

    expect(cleanOptionalBoolean(true)).toBe(true);
    expect(cleanOptionalBoolean(false)).toBe(false);
    expect(cleanOptionalBoolean("true")).toBeUndefined();
    expect(cleanOptionalBoolean("false")).toBeUndefined();
    expect(cleanOptionalBoolean(1)).toBeUndefined();
    expect(cleanOptionalBoolean(0)).toBeUndefined();
    expect(cleanOptionalBoolean(null)).toBeUndefined();
    expect(cleanOptionalBoolean(undefined)).toBeUndefined();
    expect(cleanOptionalBoolean({})).toBeUndefined();
  });
});

describe("MeltemWidgetCard default hooks and lifecycle", () => {
  it("exposes static metadata, default sizing, config state reactivity, and language resolution", async () => {
    document.documentElement.lang = "en";
    expect(MinimalWidgetCard.getStubConfig()).toEqual({
      type: "custom:meltem-filter-maintenance-card",
      show_header: true,
    });
    const form = MinimalWidgetCard.getConfigForm();
    expect(form.schema.map((f) => f.name)).toEqual(["show_header", "room_navigation_enabled"]);

    const callWS = mockCallWS(async (msg) => ({
      language: String(msg.language ?? "en"),
      value: `v-${String(msg.language ?? "en")}`,
    }));
    const card = mountCard<MinimalWidgetCard>(MINIMAL_TAG);
    expect(card.getCardSize()).toBe(3);
    expect(card.getGridOptions()).toEqual({ columns: "full", rows: "auto" });
    expect(card.hass).toBeUndefined();
    expect(card.hasConfig()).toBe(false);
    expect(card.currentLang()).toBe("en");

    // Malformed configs normalize cleanly and mark _hasConfig.
    card.setConfig(null);
    expect(card.hasConfig()).toBe(true);
    expect(card.currentConfig()).toEqual({
      type: undefined,
      show_header: undefined,
      language: undefined,
    });
    card.setConfig([] as unknown as MinimalConfig);

    // Attach hass: fetches with default _wsParams() and invokes default _watchKey() + _onPayload().
    const hass = makeMockHass({ language: "en", callWS });
    card.hass = hass;
    expect(card.hass).toBe(hass);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".val")?.textContent).toBe("v-en");
    });
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(callWS).toHaveBeenCalledWith({
      type: "meltem_ventilation/minimal",
      language: "en",
    });

    // Display-only setConfig re-renders via inherited _config state without refetching.
    card.setConfig({ show_header: false, language: "en" });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".header-flag")?.textContent).toBe("false");
    expect(callWS).toHaveBeenCalledTimes(1);

    // Updating hass with default null reactivity signature does not force extra requestUpdate().
    const reqSpy = vi.spyOn(card, "requestUpdate");
    card.hass = makeMockHass({ language: "en", callWS });
    await card.updateComplete;
    expect(reqSpy).not.toHaveBeenCalled();
    reqSpy.mockRestore();

    // Changing effective language triggers a "refetch" reset without clearing prior data first.
    card.setConfig({ show_header: true, language: "  de  " });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".val")?.textContent).toBe("v-de");
    });
    expect(callWS).toHaveBeenCalledTimes(2);
    expect(callWS).toHaveBeenLastCalledWith({
      type: "meltem_ventilation/minimal",
      language: "de",
    });
    expect(card.currentLang()).toBe("de");

    // Detaching hass falls back to payload language when config.language is unset.
    card.setConfig({ show_header: true });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".val")?.textContent).toBe("v-en");
    });
    card.hass = null;
    expect(card.hass).toBeUndefined();
    expect(card.currentLang()).toBe("en");
  });
});

describe("MeltemWidgetCard custom hooks, reset actions, and hass reactivity", () => {
  it("supports custom options, clear vs refetch vs none resets, dynamic sizing, and hass signature reactivity", async () => {
    const sub = makeSubHass<TestPayload>(
      { language: "en", value: "unit-a" },
      { language: "en", config: { unit_system: { temperature: "°C" } } },
    );

    const card = mountCard<CustomHooksWidgetCard>(CUSTOM_TAG);
    expect(card.getCardSize()).toBe(4);
    expect(card.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    // Forwarding rawInput allows strict cards to reject malformed config without mutating state.
    card.rejectRawInput = true;
    expect(() => card.setConfig(null)).toThrow("Invalid configuration");
    expect(card.lastRawInput).toBeNull();
    expect(card.configChanges).toHaveLength(0);
    card.rejectRawInput = false;

    // Initial setConfig sets hadConfig=false -> true and passes normalized config to _onConfigChanged.
    card.setConfig({ unit: "  slave_2  ", layout: "tile" });
    expect(card.getCardSize()).toBe(2);
    expect(card.getGridOptions()).toEqual({ columns: 6, min_columns: 6, rows: "auto" });
    expect(card.configChanges).toHaveLength(1);
    expect(card.configChanges[0]).toEqual({
      prev: {},
      next: { type: undefined, unit: "slave_2", layout: "tile", language: undefined },
      hadConfig: false,
      configAlreadyUpdated: true,
    });

    // Attach hass: invokes _onHassChanged, _wsParams, _watchKey, and _onPayload.
    card.hass = sub.hass;
    await settle(card);
    expect(card.customParamsCalls).toBeGreaterThanOrEqual(1);
    expect(card.customWatchCalls).toBeGreaterThanOrEqual(1);
    expect(card.payloadHookCalls).toEqual([{ language: "en", value: "unit-a" }]);
    expect(card.hassChanges).toEqual([{ prev: null, next: sub.hass }]);
    expect(card.shadowRoot?.querySelector(".unit")?.textContent).toBe("slave_2");
    expect(card.shadowRoot?.querySelector(".val")?.textContent).toBe("unit-a");

    // Subclass own reactive properties coexist cleanly with inherited _config reactivity.
    card.bumpLocalCount();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".count")?.textContent).toBe("1");

    // Layout-only change ("none" reset): updates size/config without re-subscribing or clearing data.
    card.setConfig({ unit: "slave_2", layout: "compact" });
    await card.updateComplete;
    expect(card.getCardSize()).toBe(3);
    expect(card.configChanges[1]?.hadConfig).toBe(true);
    expect(sub.subscribeMessage).toHaveBeenCalledTimes(1);
    expect(card.data).toEqual({ language: "en", value: "unit-a" });

    // Hass reactivity signature transitions symmetrically across null <-> string, and stays inert when unchanged.
    const noUnitHass = { ...sub.hass, config: undefined };
    card.hass = noUnitHass;
    const reqSpy = vi.spyOn(card, "requestUpdate");
    // Unchanged null -> null stays inert.
    card.hass = { ...sub.hass, config: undefined };
    expect(reqSpy).not.toHaveBeenCalled();

    // null -> "°F" triggers requestUpdate().
    const fahrenheitHass = { ...sub.hass, config: { unit_system: { temperature: "°F" } } };
    card.hass = fahrenheitHass;
    expect(reqSpy).toHaveBeenCalledTimes(1);
    reqSpy.mockClear();

    // Identical signature "°F" -> "°F" does not trigger requestUpdate().
    card.hass = { ...sub.hass, config: { unit_system: { temperature: "°F" } } };
    expect(reqSpy).not.toHaveBeenCalled();

    // "°F" -> "°C" triggers requestUpdate().
    card.hass = { ...sub.hass, config: { unit_system: { temperature: "°C" } } };
    expect(reqSpy).toHaveBeenCalledTimes(1);
    reqSpy.mockClear();

    // "°C" -> null triggers requestUpdate() symmetrically.
    card.hass = { ...sub.hass, config: undefined };
    expect(reqSpy).toHaveBeenCalledTimes(1);
    reqSpy.mockClear();

    // Unchanged base + custom signature stays inert even when unrelated hass fields change.
    card.customSig = () => null;
    card.hass = { ...sub.hass, config: undefined, states: {} };
    expect(reqSpy).not.toHaveBeenCalled();

    // Base unit-system change still triggers requestUpdate() even when subclass customSig returns null.
    card.hass = { ...sub.hass, config: { unit_system: { temperature: "K" } } };
    expect(reqSpy).toHaveBeenCalledTimes(1);
    reqSpy.mockRestore();

    // Language change ("refetch" reset): _onConfigChanged executes strictly before _wsParams and sync _onPayload.
    card.lifecycleTrace = [];
    card.setConfig({ unit: "slave_2", layout: "compact", language: "de" });
    await settle(card);
    expect(sub.subscribeMessage).toHaveBeenCalledTimes(2);
    expect(sub.subscribeMessage).toHaveBeenLastCalledWith(expect.any(Function), {
      type: "meltem_ventilation/subscribe_custom",
      language: "de",
      unit: "slave_2",
    });
    expect(card.lifecycleTrace).toEqual([
      "onConfigChanged:slave_2",
      "wsParams:slave_2",
      "onPayload:unit-a",
    ]);

    // Target change ("clear" reset): _onConfigChanged runs before _wsParams and sync _onPayload.
    card.lifecycleTrace = [];
    card.setConfig({ unit: "slave_3", layout: "compact", language: "de" });
    await settle(card);
    expect(sub.subscribeMessage).toHaveBeenCalledTimes(3);
    expect(sub.subscribeMessage).toHaveBeenLastCalledWith(expect.any(Function), {
      type: "meltem_ventilation/subscribe_custom",
      language: "de",
      unit: "slave_3",
    });
    expect(card.lifecycleTrace).toEqual([
      "onConfigChanged:slave_3",
      "wsParams:slave_3",
      "onPayload:unit-a",
    ]);

    // Detaching hass notifies _onHassChanged without triggering signature requestUpdate().
    const prevHass = card.hass;
    card.customSig = (h) => h?.config?.unit_system?.temperature ?? null;
    card.hass = undefined;
    expect(card.hass).toBeUndefined();
    expect(card.hassChanges.at(-1)).toEqual({ prev: prevHass, next: undefined });
  });

  it("integrates cleanly behind createLazyCardClass wrapper with static metadata and _config reactivity", async () => {
    const LAZY_TAG = "mv-test-lazy-wrapped-widget-card";
    const meta = cardMeta("meltem-room-card");
    const LazyCtor = createLazyCardClass({
      ...meta,
      tagName: LAZY_TAG,
      load: async () => CustomHooksWidgetCard,
    });
    defineElementOnce(LAZY_TAG, LazyCtor);

    expect(LazyCtor.getStubConfig()).toEqual(meta.stubConfig());
    expect(LazyCtor.getConfigForm?.()).toHaveProperty("schema");

    const sub = makeSubHass<TestPayload>({ language: "en", value: "lazy-ok" });
    const wrapper = document.createElement(LAZY_TAG) as HTMLElement & {
      setConfig: (c: CustomConfig) => void;
      hass: HomeAssistant | undefined;
      getCardSize: () => number;
      getGridOptions: () => Record<string, unknown>;
    };
    wrapper.setConfig({ unit: "slave_2", layout: "tile" });
    wrapper.hass = sub.hass;
    document.body.appendChild(wrapper);

    await vi.waitFor(() => {
      const inner = wrapper.firstElementChild as CustomHooksWidgetCard | null;
      expect(inner?.shadowRoot?.querySelector(".val")?.textContent).toBe("lazy-ok");
    });

    const inner = wrapper.firstElementChild as CustomHooksWidgetCard;
    expect(wrapper.getCardSize()).toBe(2);
    expect(wrapper.getGridOptions()).toEqual({ columns: 6, min_columns: 6, rows: "auto" });
    expect(inner.shadowRoot?.querySelector(".unit")?.textContent).toBe("slave_2");

    wrapper.setConfig({ unit: "slave_3", layout: "compact" });
    await vi.waitFor(() => {
      expect(inner.shadowRoot?.querySelector(".unit")?.textContent).toBe("slave_3");
    });
    expect(wrapper.getCardSize()).toBe(3);
  });

  it("preserves cached data during refetch resets and clears cached data immediately on clear resets", async () => {
    const refetchDeferred = createDeferred<TestPayload>();
    const clearDeferred = createDeferred<TestPayload>();
    let call = 0;
    const callWS = mockCallWS(() => {
      call += 1;
      if (call === 1) return Promise.resolve({ language: "en", value: "initial" });
      if (call === 2) return refetchDeferred.promise;
      return clearDeferred.promise;
    });

    const card = mountCard<CustomHooksWidgetCard>(
      CUSTOM_TAG,
      { unit: "slave_2", language: "en" },
      makeMockHass({ language: "en", callWS }),
    );
    await vi.waitFor(() => {
      expect(card.data).toEqual({ language: "en", value: "initial" });
    });

    // Language change ("refetch"): keeps prior data visible while request is in flight.
    card.setConfig({ unit: "slave_2", language: "de" });
    expect(card.data).toEqual({ language: "en", value: "initial" });
    refetchDeferred.resolve({ language: "de", value: "refetched" });
    await vi.waitFor(() => {
      expect(card.data).toEqual({ language: "de", value: "refetched" });
    });

    // Target change ("clear"): drops prior data immediately while request is in flight.
    card.setConfig({ unit: "slave_3", language: "de" });
    expect(card.data).toBeNull();
    clearDeferred.resolve({ language: "de", value: "cleared-and-loaded" });
    await vi.waitFor(() => {
      expect(card.data).toEqual({ language: "de", value: "cleared-and-loaded" });
    });
  });

  it("triggers re-renders on in-place hass theme, locale, and unit-system mutations and preserves base reactivity when subclasses override _hassReactivitySignature", async () => {
    const mutableThemes: { darkMode?: boolean; theme?: string } = {
      darkMode: false,
      theme: "default",
    };
    const mutableLocale: { language?: string; number_format?: string; time_format?: string } = {
      language: "en",
      number_format: "language",
      time_format: "24",
    };
    const mutableUnitSystem: { temperature?: string; length?: string; volume?: string } = {
      temperature: "°C",
      length: "km",
      volume: "L",
    };
    const mutableHass: {
      language: string;
      locale: typeof mutableLocale;
      themes: typeof mutableThemes;
      config: { unit_system: typeof mutableUnitSystem };
      callWS: HomeAssistant["callWS"];
    } = {
      language: "en",
      locale: mutableLocale,
      themes: mutableThemes,
      config: { unit_system: mutableUnitSystem },
      callWS: mockCallWS(async () => ({ language: "en", value: "live" })),
    };

    const card = mountCard<MinimalWidgetCard>(MINIMAL_TAG, { show_header: true }, mutableHass);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".val")?.textContent).toBe("live");
    });

    const reqSpy = vi.spyOn(card, "requestUpdate");

    // Re-assigning the identical unmutated hass object stays inert.
    card.hass = mutableHass;
    expect(reqSpy).not.toHaveBeenCalled();

    // In-place darkMode toggle on the exact same hass and themes object references triggers update.
    mutableThemes.darkMode = true;
    card.hass = mutableHass;
    expect(reqSpy).toHaveBeenCalledTimes(1);
    reqSpy.mockClear();

    // In-place theme name change triggers update.
    mutableThemes.theme = "catppuccin";
    card.hass = mutableHass;
    expect(reqSpy).toHaveBeenCalledTimes(1);
    reqSpy.mockClear();

    // In-place locale language and time format changes trigger update.
    mutableLocale.language = "de";
    card.hass = mutableHass;
    expect(reqSpy).toHaveBeenCalledTimes(1);
    reqSpy.mockClear();

    mutableLocale.time_format = "12";
    card.hass = mutableHass;
    expect(reqSpy).toHaveBeenCalledTimes(1);
    reqSpy.mockClear();

    // In-place unit_system temperature and length mutations trigger update.
    mutableUnitSystem.temperature = "°F";
    card.hass = mutableHass;
    expect(reqSpy).toHaveBeenCalledTimes(1);
    reqSpy.mockClear();

    mutableUnitSystem.length = "mi";
    card.hass = mutableHass;
    expect(reqSpy).toHaveBeenCalledTimes(1);
    reqSpy.mockClear();

    // Repeated assignment after mutations settle stays inert.
    card.hass = mutableHass;
    expect(reqSpy).not.toHaveBeenCalled();
    reqSpy.mockRestore();

    // Subclasses overriding _hassReactivitySignature still inherit base darkMode/theme reactivity.
    const customCard = mountCard<CustomHooksWidgetCard>(
      CUSTOM_TAG,
      { unit: "slave_2" },
      mutableHass,
    );
    await vi.waitFor(() => {
      expect(customCard.data?.value).toBe("live");
    });
    customCard.customSig = () => "entity-unit-fixed";
    customCard.hass = mutableHass;
    const customSpy = vi.spyOn(customCard, "requestUpdate");
    customCard.hass = mutableHass;
    expect(customSpy).not.toHaveBeenCalled();

    mutableThemes.darkMode = false;
    customCard.hass = mutableHass;
    expect(customSpy).toHaveBeenCalledTimes(1);
    customSpy.mockRestore();
  });
});
