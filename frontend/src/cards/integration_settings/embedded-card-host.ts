/**
 * Embedded Lovelace card host (`<mv-embedded-card-host>`) used inside the
 * Settings Workspace right-hand detail pane to mount existing Meltem cards
 * (`meltem-device-config-hub-card`, `meltem-unit-settings-card`,
 * `meltem-schedule-card`) without nested card borders or duplicated logic.
 */

import { css, html, LitElement, type PropertyValues, type TemplateResult } from "lit";

import { defineElementOnce } from "../../registry.ts";
import type { HomeAssistant } from "../../types.ts";
import type { LovelaceCardElement } from "../lazy_wrappers.ts";

export type EmbeddedMeltemCardTag =
  "meltem-device-config-hub-card" | "meltem-unit-settings-card" | "meltem-schedule-card";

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

export class MvEmbeddedCardHost extends LitElement {
  static override styles = css`
    :host {
      display: block;
      min-width: 0;
    }

    .ig-embed-slot {
      display: block;
      min-width: 0;
    }
  `;

  static override properties = {
    cardTag: { attribute: false },
    cardConfig: { attribute: false },
    hass: { attribute: false },
  };

  declare cardTag: EmbeddedMeltemCardTag | undefined;
  declare cardConfig: Readonly<Record<string, unknown>> | undefined;
  declare hass: HomeAssistant | null | undefined;

  private _mountedTag: EmbeddedMeltemCardTag | null = null;
  private _mountedEl: LovelaceCardElement | null = null;
  private _appliedConfig: Readonly<Record<string, unknown>> | null = null;
  private _mountGen = 0;

  get mountedElement(): LovelaceCardElement | null {
    return this._mountedEl;
  }

  override disconnectedCallback(): void {
    this._mountGen += 1;
    super.disconnectedCallback();
  }

  protected override updated(changed: PropertyValues): void {
    if (changed.has("cardTag") || !this._mountedEl || this._mountedTag !== this.cardTag) {
      void this._ensureMounted();
      return;
    }
    this._syncMountedElement();
  }

  private async _ensureMounted(): Promise<void> {
    const tag = this.cardTag;
    const slot = this.renderRoot.querySelector<HTMLElement>(".ig-embed-slot");
    if (!tag || !slot) return;

    const gen = ++this._mountGen;
    if (!customElements.get(tag)) {
      try {
        const loader = _CARD_LOADERS[tag];
        const ctor = await loader();
        if (!this.isConnected || gen !== this._mountGen || this.cardTag !== tag) return;
        defineElementOnce(tag, ctor);
      } catch {
        return;
      }
    }

    const el = document.createElement(tag) as LovelaceCardElement;
    el.setAttribute("data-mv-embedded", "");
    this._mountedTag = tag;
    this._mountedEl = el;
    this._appliedConfig = null;
    slot.replaceChildren(el);
    this._syncMountedElement();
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
    return html`<div class="ig-embed-slot"></div>`;
  }
}

defineElementOnce("mv-embedded-card-host", MvEmbeddedCardHost);
