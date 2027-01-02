/**
 * Shared Lit base class and config-normalization helpers for Meltem Modbus
 * WebSocket-backed Lovelace widget cards.
 *
 * Kept out of the eager entry bundle (`index.ts`, `lazy_wrappers.ts`,
 * `meta.ts`, `strategy.ts`) so non-Meltem dashboards stay Lit-free.
 */

import { LitElement, type PropertyDeclarations } from "lit";

import { WidgetDataController } from "../controllers/widget_data.ts";
import { RUNTIME_CORE_MODULES } from "../shared/runtime_core.ts";
import type { HomeAssistant } from "../types.ts";
import {
  type CardConfigForm,
  resolveCardSize,
  resolveGridOptions,
  type WidgetCardMeta,
} from "./meta.ts";
import { resolveCardLang } from "./shared.ts";

/** Normalize an untrusted Lovelace card config into a plain key-value record. */
export function asConfigRecord(config: unknown): Record<string, unknown> {
  return config !== null && typeof config === "object" && !Array.isArray(config)
    ? (config as Record<string, unknown>)
    : {};
}

/** Return a trimmed non-empty string config value, or `undefined`. */
export function cleanConfigString(value: unknown): string | undefined {
  return typeof value === "string" ? value.trim() || undefined : undefined;
}

/** Return a boolean config value, or `undefined` for missing or non-boolean inputs. */
export function cleanOptionalBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

export interface WidgetCardBaseConfig {
  readonly type?: string;
  readonly language?: string;
}

export interface WidgetPayloadWithLanguage {
  readonly language?: string | null;
}

export type ConfigResetAction = "none" | "refetch" | "clear";

export interface WidgetCardOptions<TConfig extends WidgetCardBaseConfig> {
  readonly subscribeType: string;
  readonly fallbackType: string;
  readonly initialConfig: TConfig;
}

export abstract class MeltemWidgetCard<
  TConfig extends WidgetCardBaseConfig,
  TPayload extends WidgetPayloadWithLanguage,
> extends LitElement {
  protected static readonly _runtimeCore = RUNTIME_CORE_MODULES;
  protected static _meta: WidgetCardMeta;

  static override properties: PropertyDeclarations = {
    _config: { state: true },
  };

  static getStubConfig(): Record<string, unknown> {
    // biome-ignore lint/complexity/noThisInStatic: subclasses override static _meta polymorphically
    return this._meta.stubConfig();
  }

  static getConfigForm(): CardConfigForm {
    // biome-ignore lint/complexity/noThisInStatic: subclasses override static _meta polymorphically
    return this._meta.configForm();
  }

  declare protected _config: TConfig;

  protected readonly _widget: WidgetDataController<TPayload>;
  protected _hasConfig = false;
  private _lastHassReactivitySig: string | null = null;

  constructor(options: WidgetCardOptions<TConfig>) {
    super();
    this._config = options.initialConfig;
    this._widget = new WidgetDataController<TPayload>(this, {
      subscribeType: options.subscribeType,
      fallbackType: options.fallbackType,
      getParams: () => this._wsParams(),
      getWatchKey: () => this._watchKey(),
      onData: (payload) => {
        this._onPayload(payload);
        this._lastHassReactivitySig = this._computeHassReactivitySignature(this._widget.hass);
      },
    });
  }

  public setConfig(config: TConfig | null | undefined): void {
    const raw = asConfigRecord(config);
    const prevConfig = this._config;
    const hadConfig = this._hasConfig;
    const nextConfig = this._normalizeConfig(raw, config);
    const action = this._configResetAction(prevConfig, nextConfig, hadConfig);
    this._config = nextConfig;
    this._hasConfig = true;
    this._onConfigChanged(prevConfig, nextConfig, hadConfig);
    if (action === "clear") {
      this._widget.resetForConfig(true);
    } else if (action === "refetch") {
      this._widget.resetForConfig(false);
    }
  }

  public set hass(hass: HomeAssistant | null | undefined) {
    const prevHass = this._widget.hass;
    const prevSig = this._lastHassReactivitySig;
    this._widget.setHass(hass);
    this._onHassChanged(prevHass, hass);
    const nextSig = this._computeHassReactivitySignature(hass);
    this._lastHassReactivitySig = nextSig;
    if (hass && nextSig !== prevSig) {
      this.requestUpdate();
    }
  }

  public get hass(): HomeAssistant | undefined {
    return this._widget.hass ?? undefined;
  }

  public getCardSize(): number {
    return resolveCardSize(
      (this.constructor as typeof MeltemWidgetCard)._meta,
      this._cardSizeOptions(),
    );
  }

  public getGridOptions(): Record<string, unknown> {
    return resolveGridOptions(
      (this.constructor as typeof MeltemWidgetCard)._meta,
      this._cardSizeOptions(),
    );
  }

  protected abstract _normalizeConfig(raw: Record<string, unknown>, rawInput?: unknown): TConfig;

  protected _wsParams(): Record<string, unknown> {
    return {
      language: resolveCardLang(this._widget.hass, this._config.language),
    };
  }

  protected _watchKey(): string {
    return "";
  }

  protected _onPayload(_payload: TPayload): void {}

  protected _cardSizeOptions(): object | undefined {
    return undefined;
  }

  protected _configResetAction(
    prevConfig: TConfig,
    nextConfig: TConfig,
    _hadConfig: boolean,
  ): ConfigResetAction {
    return resolveCardLang(this._widget.hass, prevConfig.language) !==
      resolveCardLang(this._widget.hass, nextConfig.language)
      ? "refetch"
      : "none";
  }

  protected _onConfigChanged(
    _prevConfig: TConfig,
    _nextConfig: TConfig,
    _hadConfig: boolean,
  ): void {}

  private _baseHassReactivitySignature(hass: HomeAssistant): string {
    const darkMode = typeof hass.themes?.darkMode === "boolean" ? String(hass.themes.darkMode) : "";
    const theme = typeof hass.themes?.theme === "string" ? hass.themes.theme : "";
    const language = typeof hass.language === "string" ? hass.language : "";
    const localeLanguage = typeof hass.locale?.language === "string" ? hass.locale.language : "";
    const numberFormat =
      typeof hass.locale?.number_format === "string" ? hass.locale.number_format : "";
    const timeFormat = typeof hass.locale?.time_format === "string" ? hass.locale.time_format : "";
    const unitSystem = hass.config?.unit_system;
    const tempUnit = typeof unitSystem?.temperature === "string" ? unitSystem.temperature : "";
    const lengthUnit = typeof unitSystem?.length === "string" ? unitSystem.length : "";
    const volumeUnit = typeof unitSystem?.volume === "string" ? unitSystem.volume : "";
    return `${darkMode}|${theme}|${language}|${localeLanguage}|${numberFormat}|${timeFormat}|${tempUnit}|${lengthUnit}|${volumeUnit}`;
  }

  private _computeHassReactivitySignature(hass: HomeAssistant | null | undefined): string | null {
    if (!hass) return null;
    const base = this._baseHassReactivitySignature(hass);
    const extra = this._hassReactivitySignature(hass);
    return extra !== null ? `${base}||${extra}` : base;
  }

  protected _hassReactivitySignature(_hass: HomeAssistant | null | undefined): string | null {
    return null;
  }

  protected _onHassChanged(
    _prevHass: HomeAssistant | null | undefined,
    _nextHass: HomeAssistant | null | undefined,
  ): void {}

  protected _lang(): string {
    return resolveCardLang(this._widget.hass, this._config.language, this._widget.data?.language);
  }
}
