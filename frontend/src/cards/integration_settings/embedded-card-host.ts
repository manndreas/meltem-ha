/**
 * Embedded Lovelace card host (`<mv-embedded-card-host>`) used inside the
 * Settings Workspace right-hand detail pane to mount existing Meltem cards
 * (`meltem-device-config-hub-card`, `meltem-unit-settings-card`,
 * `meltem-schedule-card`) without nested card borders or duplicated logic.
 *
 * Provides:
 * - Immediate stale-child teardown + skeleton while a new card chunk loads,
 * - Explicit error + Retry UI whenever a dynamic chunk fails to load,
 * - Typed `DirtyGuard` delegation (`hasUnsavedChanges`, `discardUnsavedChanges`),
 * - Queued unit actions (`refresh` / `copy`) so clicks during chunk load are never dropped.
 */

import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";

import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N } from "../../generated/i18n/common.ts";
import { INTEGRATION_SETTINGS_CARD_I18N } from "../../generated/i18n/integration_settings.ts";
import { defineElementOnce } from "../../registry.ts";
import { ownGet } from "../../shared/format.ts";
import { MV_BUTTON_STYLES, MV_CARD_CHROME_STYLES, MV_TOKENS } from "../../styles/tokens.ts";
import type { HomeAssistant } from "../../types.ts";
import { renderCardSkeleton, renderErrorBox } from "../chrome.ts";
import type { LovelaceCardElement } from "../lazy_wrappers.ts";
import { resolveCardLang, tCard } from "../shared.ts";

export type EmbeddedMeltemCardTag =
  "meltem-device-config-hub-card" | "meltem-unit-settings-card" | "meltem-schedule-card";

export type EmbeddedUnitAction = "refresh" | "copy";

interface EmbeddedCardApi extends HTMLElement {
  hasUnsavedChanges?: () => boolean;
  discardUnsavedChanges?: () => void;
  triggerRefresh?: () => void;
  toggleCopyPanel?: () => void;
}

const _CARD_LOADERS: Readonly<
  Record<EmbeddedMeltemCardTag, () => Promise<CustomElementConstructor>>
> = {
  "meltem-device-config-hub-card": async () =>
    (await import("../device_config_hub/device-config-hub-card.ts")).MeltemDeviceConfigHubCard,
  "meltem-unit-settings-card": async () =>
    (await import("../unit_settings/unit-settings-card.ts")).MeltemUnitSettingsCard,
  "meltem-schedule-card": async () =>
    (await import("../schedule/schedule-card.ts")).MeltemScheduleCard,
};

function _shallowEqualRecord(
  a: Readonly<Record<string, unknown>> | null,
  b: Readonly<Record<string, unknown>> | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    if (!Object.hasOwn(b, key) || a[key] !== b[key]) return false;
  }
  return true;
}

function _resolveCardMethod<K extends keyof EmbeddedCardApi>(
  mounted: LovelaceCardElement | null,
  method: K,
): EmbeddedCardApi | null {
  if (!mounted) return null;
  const direct = mounted as EmbeddedCardApi;
  if (typeof direct[method] === "function") {
    return direct;
  }
  const child = mounted.firstElementChild as EmbeddedCardApi | null;
  if (child && typeof child[method] === "function") {
    return child;
  }
  return null;
}

export class MvEmbeddedCardHost extends LitElement {
  static override styles = [
    MV_TOKENS,
    MV_BUTTON_STYLES,
    MV_CARD_CHROME_STYLES,
    css`
      :host {
        display: block;
        min-width: 0;
      }

      .ig-embed-slot {
        display: block;
        min-width: 0;
      }

      .ig-embed-state {
        display: block;
        min-width: 0;
      }
    `,
  ];

  static override properties = {
    cardTag: { attribute: false },
    cardConfig: { attribute: false },
    hass: { attribute: false },
    language: { attribute: false },
    _loading: { state: true },
    _loadError: { state: true },
  };

  declare cardTag: EmbeddedMeltemCardTag | undefined;
  declare cardConfig: Readonly<Record<string, unknown>> | undefined;
  declare hass: HomeAssistant | null | undefined;
  declare language: string | undefined;
  declare private _loading: boolean;
  declare private _loadError: string | null;

  private _mountedTag: EmbeddedMeltemCardTag | null = null;
  private _mountedEl: LovelaceCardElement | null = null;
  private _appliedConfig: Readonly<Record<string, unknown>> | null = null;
  private _pendingAction: EmbeddedUnitAction | null = null;
  private _mountGen = 0;

  constructor() {
    super();
    this._loading = false;
    this._loadError = null;
  }

  get mountedElement(): LovelaceCardElement | null {
    return this._mountedEl;
  }

  /** Return true if the currently mounted embedded card holds unsaved changes. */
  public hasUnsavedChanges(): boolean {
    const api = _resolveCardMethod(this._mountedEl, "hasUnsavedChanges");
    return api?.hasUnsavedChanges?.() === true;
  }

  /** Discard any unsaved edits inside the currently mounted embedded card. */
  public discardUnsavedChanges(): void {
    const api = _resolveCardMethod(this._mountedEl, "discardUnsavedChanges");
    api?.discardUnsavedChanges?.();
  }

  /** Dispatch a unit toolbar action (`refresh` or `copy`), queuing it if the chunk is still loading. */
  public triggerUnitAction(action: EmbeddedUnitAction): void {
    if (this._mountedEl && !this._loading) {
      this._invokeAction(action);
      return;
    }
    this._pendingAction = action;
  }

  private _invokeAction(action: EmbeddedUnitAction): void {
    if (action === "refresh") {
      _resolveCardMethod(this._mountedEl, "triggerRefresh")?.triggerRefresh?.();
    } else {
      _resolveCardMethod(this._mountedEl, "toggleCopyPanel")?.toggleCopyPanel?.();
    }
  }

  override disconnectedCallback(): void {
    this._mountGen += 1;
    this._pendingAction = null;
    this._loading = false;
    super.disconnectedCallback();
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (changed.has("cardTag")) {
      const nextTag = this.cardTag;
      if (!nextTag) {
        this._loading = false;
        this._loadError = null;
      } else if (this._mountedTag !== nextTag) {
        this._loadError = null;
        this._loading = !customElements.get(nextTag);
      }
    }
  }

  protected override updated(changed: PropertyValues): void {
    if (changed.has("cardTag") || (!this._mountedEl && !this._loadError && !this._loading)) {
      if (this.cardTag && (this._mountedTag !== this.cardTag || !this._mountedEl)) {
        void this._ensureMounted();
        return;
      }
      if (!this.cardTag && this._mountedEl) {
        this._clearMounted();
        return;
      }
    }
    this._syncMountedElement();
  }

  private _clearMounted(): void {
    this._mountedTag = null;
    this._mountedEl = null;
    this._appliedConfig = null;
    this._pendingAction = null;
    const slot = this.renderRoot.querySelector<HTMLElement>(".ig-embed-slot");
    slot?.replaceChildren();
  }

  private _resolvedLang(): string {
    return resolveCardLang(this.hass ?? null, this.language);
  }

  private async _ensureMounted(): Promise<void> {
    const tag = this.cardTag;
    const slot = this.renderRoot.querySelector<HTMLElement>(".ig-embed-slot");
    if (!tag || !slot) return;

    const gen = ++this._mountGen;
    if (this._mountedTag !== tag) {
      this._clearMounted();
    }
    if (this._loadError !== null) {
      this._loadError = null;
    }

    if (!customElements.get(tag)) {
      if (!this._loading) {
        this._loading = true;
      }
      try {
        const loader = ownGet(_CARD_LOADERS, tag);
        if (!loader) {
          throw new Error(`Unknown embedded card tag: ${String(tag)}`);
        }
        const ctor = await loader();
        if (!this.isConnected || gen !== this._mountGen || this.cardTag !== tag) return;
        defineElementOnce(tag, ctor);
      } catch (err: unknown) {
        if (!this.isConnected || gen !== this._mountGen || this.cardTag !== tag) return;
        const lang = this._resolvedLang();
        const reason = extractHaErrorMessage(err, undefined, lang);
        this._loading = false;
        this._pendingAction = null;
        this._loadError = tCard(INTEGRATION_SETTINGS_CARD_I18N, lang, "embed_load_error", {
          reason,
        });
        return;
      }
    }

    if (!this.isConnected || gen !== this._mountGen || this.cardTag !== tag) return;
    const el = document.createElement(tag) as LovelaceCardElement;
    el.setAttribute("data-mv-embedded", "");
    this._mountedTag = tag;
    this._mountedEl = el;
    this._appliedConfig = null;
    if (this._loading) this._loading = false;
    if (this._loadError !== null) this._loadError = null;
    slot.replaceChildren(el);
    this._syncMountedElement();

    if (this._pendingAction) {
      const action = this._pendingAction;
      this._pendingAction = null;
      this._invokeAction(action);
    }
  }

  private _syncMountedElement(): void {
    const el = this._mountedEl;
    if (!el) return;
    const cfg = this.cardConfig ?? {};
    if (!_shallowEqualRecord(this._appliedConfig, cfg)) {
      this._appliedConfig = { ...cfg };
      el.setConfig({ ...cfg });
    }
    if (this.hass !== undefined) {
      el.hass = this.hass;
    }
  }

  protected override render(): TemplateResult {
    const lang = this._resolvedLang();
    return html`
      ${
        this._loadError
          ? html`
              <div class="ig-embed-state">
                ${renderErrorBox(this._loadError, tCard(COMMON_UI_I18N, lang, "retry"), () => {
                  void this._ensureMounted();
                })}
              </div>
            `
          : this._loading
            ? html`<div class="ig-embed-state">${renderCardSkeleton([28, 72, 72])}</div>`
            : nothing
      }
      <div class="ig-embed-slot"></div>
    `;
  }
}

defineElementOnce("mv-embedded-card-host", MvEmbeddedCardHost);
