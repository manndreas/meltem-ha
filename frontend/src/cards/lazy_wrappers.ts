/**
 * Lightweight lazy-loading custom-element shells for Meltem Modbus Lovelace cards.
 *
 * Registers every card in Home Assistant's Card Picker (`window.customCards`)
 * and defines tiny zero-dependency `HTMLElement` wrappers eagerly so non-Meltem
 * dashboards pay minimal parse overhead. Card implementations are split into
 * immutable content-hashed ESM chunks loaded on demand.
 */

import { defineElementOnce, registerCustomCard } from "../registry.ts";
import { isGermanLang } from "../shared/format.ts";
import type { CustomCardRegistration, HomeAssistant } from "../types.ts";
import { CARD_METAS } from "./meta.ts";

export interface LovelaceCardElement extends HTMLElement {
  hass?: HomeAssistant;
  setConfig(config: Record<string, unknown>): void;
  getCardSize?(): number;
  getGridOptions?(): Record<string, unknown>;
}

export interface LazyCardSpec {
  tagName: string;
  card: CustomCardRegistration;
  stubConfig: () => Record<string, unknown>;
  configForm?: () => Record<string, unknown>;
  cardSize: number;
  gridOptions: Record<string, unknown>;
  load: () => Promise<CustomElementConstructor>;
}

const _LAZY_RETRY_COOLDOWN_MS = 15_000;

export function createLazyCardClass(spec: LazyCardSpec): CustomElementConstructor {
  let pendingLoad: Promise<string> | null = null;
  const implTag = `${spec.tagName}-impl`;

  const ensureImplRegistered = (): Promise<string> => {
    if (customElements.get(implTag)) {
      return Promise.resolve(implTag);
    }
    if (!pendingLoad) {
      pendingLoad = spec
        .load()
        .then((LoadedCtor) => {
          if (!customElements.get(implTag)) {
            class LazyCardImpl extends LoadedCtor {}
            defineElementOnce(implTag, LazyCardImpl);
          }
          return implTag;
        })
        .catch((err: unknown) => {
          pendingLoad = null;
          throw err;
        });
    }
    return pendingLoad;
  };

  const LazyClass = class MeltemLazyCard extends HTMLElement {
    private _inner: LovelaceCardElement | null = null;
    private _config: Record<string, unknown> | undefined;
    private _hasConfig = false;
    private _hass: HomeAssistant | undefined;
    private _loading = false;
    private _mountGen = 0;
    private _retryAfterMs = 0;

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
        void this._mountInner(true);
      }
    }

    set hass(value: HomeAssistant | undefined) {
      this._hass = value;
      if (this._inner) {
        this._inner.hass = value;
      } else if (value) {
        void this._mountInner(false);
      }
    }

    get hass(): HomeAssistant | undefined {
      return this._inner ? this._inner.hass : this._hass;
    }

    getCardSize(): number {
      if (this._inner?.getCardSize) {
        return this._inner.getCardSize();
      }
      if (spec.tagName === "meltem-room-card") {
        if (this._config?.layout === "tile") return 2;
        if (this._config?.layout === "compact") return 3;
      }
      if (
        spec.tagName === "meltem-unit-settings-card" &&
        this._config?.default_expand_curves === true
      ) {
        return 6;
      }
      return spec.cardSize;
    }

    getGridOptions(): Record<string, unknown> {
      if (this._inner?.getGridOptions) {
        return this._inner.getGridOptions();
      }
      if (spec.tagName === "meltem-room-card" && this._config?.layout === "tile") {
        return { columns: 6, min_columns: 6, rows: "auto" };
      }
      return { ...spec.gridOptions };
    }

    connectedCallback(): void {
      this.style.display = "block";
      this._retryAfterMs = 0;
      if (!this._inner) {
        void this._mountInner(true);
      }
    }

    disconnectedCallback(): void {
      this._mountGen += 1;
      this._loading = false;
    }

    private async _mountInner(force = false): Promise<void> {
      if (this._inner || this._loading) return;
      if (!force && Date.now() < this._retryAfterMs) return;
      const gen = ++this._mountGen;
      this._loading = true;
      try {
        const resolvedTag = await ensureImplRegistered();
        if (this._inner || gen !== this._mountGen || !this.isConnected) return;
        const inner = document.createElement(resolvedTag) as LovelaceCardElement;
        if (this._hasConfig && this._config !== undefined) {
          inner.setConfig(this._config);
        }
        this.replaceChildren(inner);
        if (this._hass !== undefined) {
          inner.hass = this._hass;
        }
        this._inner = inner;
        this._retryAfterMs = 0;
      } catch (err) {
        if (gen !== this._mountGen || !this.isConnected) return;
        this._retryAfterMs = Date.now() + _LAZY_RETRY_COOLDOWN_MS;
        const lang =
          (typeof this._config?.language === "string" ? this._config.language : undefined) ||
          this._hass?.locale?.language ||
          this._hass?.language ||
          (typeof document !== "undefined" ? document.documentElement?.lang : undefined);
        const de = isGermanLang(lang);
        const msg = err instanceof Error ? err.message : String(err);
        const cardWrap = document.createElement("ha-card");
        cardWrap.style.cssText =
          "display:block;padding:12px 14px;background:var(--ha-card-background,var(--card-background-color,#fff));color:var(--primary-text-color);";
        const styleEl = document.createElement("style");
        styleEl.textContent =
          ".mv-lazy-retry:hover{border-color:var(--primary-color,#03a9f4);background:color-mix(in srgb,var(--primary-color,#03a9f4) 7%,transparent);}.mv-lazy-retry:focus-visible{outline:2px solid var(--primary-color,#03a9f4);outline-offset:2px;}";
        const box = document.createElement("div");
        box.className = "mv-lazy-error";
        box.setAttribute("role", "alert");
        box.style.cssText =
          "display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:8px 10px;border-radius:6px;background:color-mix(in srgb,var(--error-color,#e53935) 10%,transparent);border:1px solid color-mix(in srgb,var(--error-color,#e53935) 40%,transparent);border-inline-start:3px solid var(--error-color,#e53935);color:var(--primary-text-color);font-size:13px;line-height:1.4;";
        const text = document.createElement("span");
        text.style.cssText = "min-width:0;flex:1 1 160px;overflow-wrap:anywhere;";
        text.textContent = de
          ? `Laden von ${spec.tagName} fehlgeschlagen: ${msg}`
          : `Failed to load ${spec.tagName}: ${msg}`;
        const retryBtn = document.createElement("button");
        retryBtn.type = "button";
        retryBtn.className = "mv-lazy-retry";
        retryBtn.textContent = de ? "Erneut versuchen" : "Retry";
        retryBtn.style.cssText =
          "padding:5px 10px;min-height:30px;border-radius:6px;border:1px solid var(--divider-color,rgba(127,127,127,0.36));background:var(--ha-card-background,var(--card-background-color,#fff));color:var(--primary-text-color);font:inherit;font-size:12px;font-weight:600;cursor:pointer;flex-shrink:0;";
        retryBtn.addEventListener("click", () => {
          this._retryAfterMs = 0;
          void this._mountInner(true);
        });
        box.append(text, retryBtn);
        cardWrap.append(styleEl, box);
        this.replaceChildren(cardWrap);
      } finally {
        if (gen === this._mountGen) {
          this._loading = false;
        }
      }
    }
  };
  if (spec.configForm) {
    const buildForm = spec.configForm;
    (LazyClass as unknown as { getConfigForm: () => Record<string, unknown> }).getConfigForm = () =>
      buildForm();
  }
  return LazyClass;
}

export function registerLazyCard(spec: LazyCardSpec): void {
  defineElementOnce(spec.tagName, createLazyCardClass(spec));
  registerCustomCard(spec.card);
}

const _LOADERS: Readonly<Record<string, () => Promise<CustomElementConstructor>>> = {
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
  "meltem-filter-maintenance-card": async () =>
    (await import("./filters/filter-maintenance-card.ts")).MeltemFilterMaintenanceCard,
  "meltem-system-health-card": async () =>
    (await import("./system_health/system-health-card.ts")).MeltemSystemHealthCard,
};

export function registerAllLazyCards(): void {
  for (const meta of CARD_METAS) {
    const loader = _LOADERS[meta.tagName];
    if (loader) {
      registerLazyCard({ ...meta, load: loader });
    }
  }
}
