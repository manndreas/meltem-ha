/**
 * Lightweight lazy-loading custom-element shells for Meltem Modbus Lovelace cards.
 *
 * Registers every card in Home Assistant's Card Picker (`window.customCards`)
 * and defines tiny zero-dependency `HTMLElement` wrappers eagerly so non-Meltem
 * dashboards pay minimal parse overhead. Card implementations are split into
 * immutable content-hashed ESM chunks loaded on demand.
 */

import { extractHaErrorMessage } from "../errors.ts";
import { defineElementOnce, registerCustomCard } from "../registry.ts";
import { detectLang, isGermanLang } from "../shared/format.ts";
import type { HomeAssistant } from "../types.ts";
import {
  CARD_METAS,
  type CardConfigForm,
  type CardMeta,
  type CardTagName,
  resolveCardSize,
  resolveGridOptions,
} from "./meta.ts";

export interface LovelaceCardElement extends HTMLElement {
  hass?: HomeAssistant | null;
  setConfig(config: Record<string, unknown>): void;
  getCardSize?(): number;
  getGridOptions?(): Record<string, unknown>;
}

export interface LazyCardSpec extends CardMeta {
  readonly load: () => Promise<CustomElementConstructor>;
}

export interface LazyCardConstructor extends CustomElementConstructor {
  getStubConfig(): Record<string, unknown>;
  getConfigForm?: () => CardConfigForm;
}

const _LAZY_RETRY_COOLDOWN_MS = 15_000;
const _LAZY_MIN_PLACEHOLDER_HEIGHT_PX = 56;
const _LAZY_SIZE_ROW_PX = 44;

const _LAZY_ACCENT =
  "color-mix(in srgb,var(--primary-color,#03a9f4) 68%,var(--primary-text-color,#212121))";

const _LAZY_ERROR_STYLE =
  `.mv-lazy-retry:hover:not([aria-disabled="true"]){border-color:${_LAZY_ACCENT};background:color-mix(in srgb,var(--primary-color,#03a9f4) 7%,transparent);}` +
  `.mv-lazy-retry:focus-visible{outline:2px solid ${_LAZY_ACCENT};outline-offset:2px;}` +
  '.mv-lazy-retry[aria-disabled="true"]{opacity:0.6;cursor:wait;}';

function _placeholderMinHeight(size: number): string {
  const safeSize = Number.isFinite(size) && size > 0 ? size : 1;
  return `${Math.max(_LAZY_MIN_PLACEHOLDER_HEIGHT_PX, Math.round(safeSize * _LAZY_SIZE_ROW_PX))}px`;
}

function _containsActiveElement(host: HTMLElement): boolean {
  const root = host.getRootNode();
  const active = "activeElement" in root ? root.activeElement : null;
  return active instanceof Node && host.contains(active);
}

function _buildLoadErrorCard(
  cardName: string,
  tagName: string,
  err: unknown,
  lang: string,
  onRetry: () => boolean,
): { cardWrap: HTMLElement; retryBtn: HTMLButtonElement } {
  const de = isGermanLang(lang);
  const msg = extractHaErrorMessage(err, undefined, lang);
  const cleanCardName = cardName.trim() || tagName;
  const retryLabel = de ? "Erneut versuchen" : "Retry";
  const cardWrap = document.createElement("ha-card");
  cardWrap.style.cssText =
    "display:block;box-sizing:border-box;padding:14px 16px;background:var(--ha-card-background,var(--card-background-color,#fff));color:var(--primary-text-color,#212121);";
  const styleEl = document.createElement("style");
  styleEl.textContent = _LAZY_ERROR_STYLE;
  const box = document.createElement("div");
  box.className = "mv-lazy-error";
  box.setAttribute("role", "alert");
  box.style.cssText =
    "display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:8px 10px;border-radius:6px;background:color-mix(in srgb,var(--error-color,#e53935) 10%,transparent);border:1px solid color-mix(in srgb,var(--error-color,#e53935) 40%,transparent);border-inline-start:3px solid var(--error-color,#e53935);color:var(--primary-text-color,#212121);font-size:13px;line-height:1.45;";
  const text = document.createElement("span");
  text.style.cssText = "min-width:0;flex:1 1 160px;overflow-wrap:anywhere;";
  text.textContent = de
    ? `Laden von ${cleanCardName} fehlgeschlagen: ${msg}`
    : `Failed to load ${cleanCardName}: ${msg}`;
  const retryBtn = document.createElement("button");
  retryBtn.type = "button";
  retryBtn.className = "mv-lazy-retry";
  retryBtn.textContent = retryLabel;
  retryBtn.setAttribute("aria-label", `${retryLabel}: ${cleanCardName}`);
  retryBtn.style.cssText =
    "appearance:none;box-sizing:border-box;margin:0;padding:5px 10px;min-height:30px;border-radius:6px;border:1px solid color-mix(in srgb,var(--divider-color,rgba(127,127,127,0.24)) 84%,var(--primary-text-color,#212121));background:var(--ha-card-background,var(--card-background-color,#fff));color:var(--primary-text-color,#212121);font:inherit;font-size:12px;font-weight:600;line-height:1.2;cursor:pointer;flex-shrink:0;";
  retryBtn.addEventListener("click", () => {
    if (retryBtn.getAttribute("aria-disabled") === "true") return;
    if (onRetry()) {
      retryBtn.setAttribute("aria-disabled", "true");
      retryBtn.setAttribute("aria-busy", "true");
    }
  });
  box.append(text, retryBtn);
  cardWrap.append(styleEl, box);
  return { cardWrap, retryBtn };
}

export function createLazyCardClass(spec: LazyCardSpec): LazyCardConstructor {
  let pendingLoad: Promise<string> | null = null;
  const implTag = `${spec.tagName}-impl`;

  const ensureImplRegistered = (): Promise<string> => {
    if (customElements.get(implTag)) {
      return Promise.resolve(implTag);
    }
    if (!pendingLoad) {
      pendingLoad = (async () => {
        try {
          const LoadedCtor = await spec.load();
          if (typeof LoadedCtor !== "function") {
            throw new TypeError(
              `Lazy card loader for "${spec.tagName}" did not return a constructor`,
            );
          }
          class LazyCardImpl extends LoadedCtor {}
          defineElementOnce(implTag, LazyCardImpl);
          return implTag;
        } finally {
          pendingLoad = null;
        }
      })();
    }
    return pendingLoad;
  };

  const LazyClass: LazyCardConstructor = class MeltemLazyCard extends HTMLElement {
    private _inner: LovelaceCardElement | null = null;
    private _config: Record<string, unknown> | undefined;
    private _hasConfig = false;
    private _hass: HomeAssistant | null | undefined;
    private _loading = false;
    private _mountGen = 0;
    private _retryAfterMs = 0;
    private _focusRetryOnError = false;
    private _placeholderMinHeightApplied = false;

    static getStubConfig(): Record<string, unknown> {
      return spec.stubConfig();
    }

    setConfig(config: Record<string, unknown>): void {
      this._config = config;
      this._hasConfig = true;
      this._retryAfterMs = 0;
      if (this._inner) {
        this._inner.setConfig(config);
      } else {
        if (this._placeholderMinHeightApplied) {
          this.style.minHeight = _placeholderMinHeight(resolveCardSize(spec, config));
        }
        this._mountInner(true);
      }
    }

    set hass(value: HomeAssistant | null | undefined) {
      this._hass = value;
      if (this._inner) {
        this._inner.hass = value;
      } else if (value) {
        this._mountInner(false);
      }
    }

    get hass(): HomeAssistant | null | undefined {
      return this._inner ? this._inner.hass : this._hass;
    }

    getCardSize(): number {
      if (this._inner?.getCardSize) {
        return this._inner.getCardSize();
      }
      return resolveCardSize(spec, this._config);
    }

    getGridOptions(): Record<string, unknown> {
      if (this._inner?.getGridOptions) {
        return this._inner.getGridOptions();
      }
      return resolveGridOptions(spec, this._config);
    }

    connectedCallback(): void {
      if (!this.style.display) {
        this.style.display = "block";
      }
      if (!this._inner && !this.style.minHeight) {
        this.style.minHeight = _placeholderMinHeight(resolveCardSize(spec, this._config));
        this._placeholderMinHeightApplied = true;
      }
      this._retryAfterMs = 0;
      this._mountInner(true);
    }

    disconnectedCallback(): void {
      this._mountGen += 1;
      this._loading = false;
      this._focusRetryOnError = false;
      this.removeAttribute("aria-busy");
      this._clearPlaceholderMinHeight();
    }

    private _clearPlaceholderMinHeight(): void {
      if (this._placeholderMinHeightApplied) {
        this.style.minHeight = "";
        this._placeholderMinHeightApplied = false;
      }
    }

    private _mountInner(force: boolean): boolean {
      if (!this.isConnected || this._inner || this._loading) return false;
      if (!force && Date.now() < this._retryAfterMs) return false;
      void this._loadAndMount();
      return true;
    }

    private async _loadAndMount(): Promise<void> {
      const gen = ++this._mountGen;
      this._loading = true;
      this.setAttribute("aria-busy", "true");
      try {
        const resolvedTag = await ensureImplRegistered();
        if (!this.isConnected || gen !== this._mountGen) return;
        const inner = document.createElement(resolvedTag) as LovelaceCardElement;
        if (this.hasAttribute("data-mv-embedded")) {
          inner.setAttribute("data-mv-embedded", "");
        }
        if (this._hasConfig) {
          inner.setConfig(this._config as Record<string, unknown>);
        }
        if (this._hass !== undefined) {
          inner.hass = this._hass;
        }
        this._inner = inner;
        this._clearPlaceholderMinHeight();
        this.replaceChildren(inner);
        this.removeAttribute("aria-busy");
        this._retryAfterMs = 0;
        this._focusRetryOnError = false;
      } catch (err) {
        if (!this.isConnected || gen !== this._mountGen) return;
        this._inner = null;
        this._retryAfterMs = Date.now() + _LAZY_RETRY_COOLDOWN_MS;
        this._clearPlaceholderMinHeight();
        this.removeAttribute("aria-busy");
        this._renderError(err);
      } finally {
        if (gen === this._mountGen) {
          this._loading = false;
          this.removeAttribute("aria-busy");
        }
      }
    }

    private _renderError(err: unknown): void {
      const shouldFocusRetry = this._focusRetryOnError || _containsActiveElement(this);
      this._focusRetryOnError = false;
      const lang = detectLang(
        this._hass,
        typeof this._config?.language === "string" ? this._config.language : undefined,
        undefined,
        { includeBrowser: true },
      );
      const cardName = spec.cardName ? spec.cardName(lang) : spec.card.name;
      const { cardWrap, retryBtn } = _buildLoadErrorCard(cardName, spec.tagName, err, lang, () => {
        this._focusRetryOnError = _containsActiveElement(this);
        this._retryAfterMs = 0;
        return this._mountInner(true);
      });
      this.replaceChildren(cardWrap);
      if (shouldFocusRetry) {
        retryBtn.focus();
      }
    }
  };
  if (spec.configForm) {
    const buildForm = spec.configForm;
    LazyClass.getConfigForm = () => buildForm();
  }
  return LazyClass;
}

export function registerLazyCard(spec: LazyCardSpec): void {
  const registry = globalThis.customElements;
  if (registry && !registry.get(spec.tagName)) {
    defineElementOnce(spec.tagName, createLazyCardClass(spec));
  }
  registerCustomCard(spec.card);
}

const _LOADERS: Readonly<Record<CardTagName, () => Promise<CustomElementConstructor>>> = {
  "meltem-room-card": async () => (await import("./room/room-card.ts")).MeltemRoomCard,
  "meltem-house-control-card": async () =>
    (await import("./house/house-card.ts")).MeltemHouseControlCard,
  "meltem-cross-ventilation-card": async () =>
    (await import("./cross_vent/cross-vent-card.ts")).MeltemCrossVentilationCard,
  "meltem-heat-recovery-card": async () =>
    (await import("./hrv/hrv-card.ts")).MeltemHeatRecoveryCard,
  "meltem-climate-chart-card": async () =>
    (await import("./climate_chart/climate-chart-card.ts")).MeltemClimateChartCard,
  "meltem-climate-matrix-card": async () =>
    (await import("./climate_matrix/climate-matrix-card.ts")).MeltemClimateMatrixCard,
  "meltem-unit-settings-card": async () =>
    (await import("./unit_settings/unit-settings-card.ts")).MeltemUnitSettingsCard,
  "meltem-schedule-card": async () =>
    (await import("./schedule/schedule-card.ts")).MeltemScheduleCard,
  "meltem-device-config-hub-card": async () =>
    (await import("./device_config_hub/device-config-hub-card.ts")).MeltemDeviceConfigHubCard,
  "meltem-integration-settings-card": async () =>
    (await import("./integration_settings/integration-settings-card.ts"))
      .MeltemIntegrationSettingsCard,
  "meltem-filter-maintenance-card": async () =>
    (await import("./filters/filter-maintenance-card.ts")).MeltemFilterMaintenanceCard,
  "meltem-system-health-card": async () =>
    (await import("./system_health/system-health-card.ts")).MeltemSystemHealthCard,
};

export function registerAllLazyCards(): void {
  for (const meta of CARD_METAS) {
    registerLazyCard({ ...meta, load: _LOADERS[meta.tagName] });
  }
}
