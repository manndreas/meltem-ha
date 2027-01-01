/**
 * Shared Lit base class and config-normalization helpers for Meltem Modbus
 * WebSocket-backed Lovelace widget cards.
 *
 * Kept out of the eager entry bundle (`index.ts`, `lazy_wrappers.ts`,
 * `meta.ts`, `strategy.ts`) so non-Meltem dashboards stay Lit-free.
 */

import { LitElement, type PropertyDeclarations } from "lit";

import { WidgetDataController } from "../controllers/widget_data.ts";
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
    const prevSig = this._hassReactivitySignature(prevHass);
    this._widget.setHass(hass);
    this._onHassChanged(prevHass, hass);
    if (hass && this._hassReactivitySignature(hass) !== prevSig) {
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

  protected _hassReactivitySignature(hass: HomeAssistant | null | undefined): string | null {
    return typeof hass?.themes?.darkMode === "boolean" ? String(hass.themes.darkMode) : null;
  }

  protected _onHassChanged(
    _prevHass: HomeAssistant | null | undefined,
    _nextHass: HomeAssistant | null | undefined,
  ): void {}

  protected _lang(): string {
    return resolveCardLang(this._widget.hass, this._config.language, this._widget.data?.language);
  }
}
