/**
 * Device Config Hub Card (`custom:meltem-device-config-hub-card`).
 *
 * Whole-house device-settings and weekly-schedule comparison matrix for the
 * `System` -> `Device settings & schedules` subview (and standalone dashboards):
 * - Responsive semantic `<table>` transforming cleanly into stacked room cards
 *   below `@container (max-width: 579px)` with `320px` reflow safety.
 * - Cross-room majority-difference highlighting across `Low / Med / High`,
 *   `Intensive`, `Schedule`, and `Standby / Buzzer` columns with non-color cues.
 * - Event-coordinated sibling synchronization (`DEVICE_CONFIG_SELECT_UNIT_EVENT`)
 *   with two-phase dirty-draft detection, inline *"Discard unsaved changes?"*
 *   confirmation bar, and standalone room-navigation fallback.
 * - Admin-only sequential per-target `Align to reference unit` popout
 *   (device settings, weekly schedule, or both) with live progress & `Cancel`.
 */

import { html, nothing, type PropertyValues, type TemplateResult } from "lit";

import {
  BulkCopyController,
  type BulkCopyStepInspection,
  EMPTY_STEP_INSPECTION,
  formatBulkCopyError,
  inspectCopyDeviceSettingsResponse,
  inspectCopyScheduleResponse,
  mergeStepInspections,
  PartialTargetCopyError,
  resolveBulkCopyToast,
} from "../../controllers/bulk_copy.ts";
import { EscapeController } from "../../controllers/escape.ts";
import { OutsidePointerController } from "../../controllers/outside_pointer.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
import {
  DEVICE_CONFIG_HUB_CARD_I18N,
  type DeviceConfigHubCardI18nKey,
} from "../../generated/i18n/device_config_hub.ts";
import type {
  DeviceConfigHubPayload,
  DeviceConfigHubUnitPayload,
} from "../../generated/ws_types.ts";
import { formatInteger } from "../../shared/format.ts";
import {
  DEVICE_CONFIG_SELECT_UNIT_EVENT,
  DEVICE_CONFIG_SIBLING_READY_EVENT,
  type DeviceConfigSelectUnitDetail,
  WS_COMMANDS,
} from "../../shared/ws_commands.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_CONFIRM_BAR_STYLES,
  MV_SELECT_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import { showToast } from "../../toast.ts";
import {
  type ConfigResetAction,
  cleanConfigString,
  cleanOptionalBoolean,
  MeltemWidgetCard,
} from "../base_card.ts";
import {
  chipToneClass,
  type IconBadgeTone,
  renderAlertRow,
  renderCardChromeState,
  renderCardHeader,
  renderDismissibleErrorBox,
  renderEmptyState,
  renderLiveRegion,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta } from "../meta.ts";
import { PopoutPositionController } from "../popout_position.ts";
import {
  canNavigateRoom,
  dispatchMoreInfo,
  focusShadowElement,
  navigateToLovelacePath,
  resolveCardLang,
  tCard,
} from "../shared.ts";
import {
  buildAlignSchedulePayload,
  buildAlignSettingsPayload,
  countDifferingUnits,
  type DeviceConfigHubCardConfig,
  findHubUnit,
  formatIntensiveCell,
  formatPresetsCell,
  formatScheduleCell,
  formatStandbyCell,
  formatSyncStatusCell,
  type HubColumnKey,
  isDifferingColumn,
  resolveAlignTargets,
  resolveSelectedUnitKey,
} from "./device-config-hub-logic.ts";
import { DEVICE_CONFIG_HUB_STYLES } from "./device-config-hub-styles.ts";

let _hubInstanceCounter = 0;

interface PendingUnitSwitch {
  readonly fromKey: string;
  readonly fromName: string;
  readonly toKey: string;
  readonly toName: string;
  readonly entryId: string | null;
}

export class MeltemDeviceConfigHubCard extends MeltemWidgetCard<
  DeviceConfigHubCardConfig,
  DeviceConfigHubPayload
> {
  protected static override _meta = cardMeta("meltem-device-config-hub-card");

  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_CHIP_STYLES,
    MV_CONFIRM_BAR_STYLES,
    MV_SELECT_STYLES,
    DEVICE_CONFIG_HUB_STYLES,
  ];

  static override properties = {
    _selectedUnitKey: { state: true },
    _hasSiblingListener: { state: true },
    _pendingSwitch: { state: true },
    _alignOpen: { state: true },
    _alignRefKey: { state: true },
    _alignIncludeSettings: { state: true },
    _alignIncludeSchedule: { state: true },
    _alignTargets: { state: true },
    _actionError: { state: true },
    _statusAnnouncement: { state: true },
  };

  private readonly _uid = `dc${++_hubInstanceCounter}`;
  private readonly _bulkCopy = new BulkCopyController(this);
  private readonly _escape: EscapeController;
  private readonly _outsidePointer: OutsidePointerController;
  private readonly _popoutPosition: PopoutPositionController;
  private _siblingReadyWindow: Window | null = null;

  declare private _selectedUnitKey: string | null;
  declare private _hasSiblingListener: boolean;
  declare private _pendingSwitch: PendingUnitSwitch | null;
  declare private _alignOpen: boolean;
  declare private _alignRefKey: string | null;
  declare private _alignIncludeSettings: boolean;
  declare private _alignIncludeSchedule: boolean;
  declare private _alignTargets: ReadonlySet<string>;
  declare private _actionError: string | null;
  declare private _statusAnnouncement: string;

  constructor() {
    super({
      subscribeType: WS_COMMANDS.subscribeDeviceConfigHub,
      fallbackType: WS_COMMANDS.deviceConfigHub,
      initialConfig: {},
    });
    this._selectedUnitKey = null;
    this._hasSiblingListener = false;
    this._pendingSwitch = null;
    this._alignOpen = false;
    this._alignRefKey = null;
    this._alignIncludeSettings = true;
    this._alignIncludeSchedule = true;
    this._alignTargets = new Set();
    this._actionError = null;
    this._statusAnnouncement = "";
    this._escape = new EscapeController(this);
    this._outsidePointer = new OutsidePointerController(this);
    this._popoutPosition = new PopoutPositionController(this);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this._outsidePointer.sync(
      this._alignOpen && !this._bulkCopy.running,
      () => this._closeAlignPanel(false),
      (path) => {
        const anchor = this.shadowRoot?.querySelector('.dc-align-anchor[data-menu="align"]');
        return Boolean(anchor && path.includes(anchor));
      },
    );
    this._popoutPosition.sync(this._alignOpen, () => [
      {
        panel: this.shadowRoot?.querySelector<HTMLElement>(".dc-align-panel"),
        preferredPlacement: "below",
      },
    ]);
  }

  private readonly _onSiblingReady = (): void => {
    this._probeSiblingListener();
  };

  public override connectedCallback(): void {
    super.connectedCallback();
    const win = this.ownerDocument?.defaultView ?? window;
    if (this._siblingReadyWindow !== win) {
      this._siblingReadyWindow?.removeEventListener(
        DEVICE_CONFIG_SIBLING_READY_EVENT,
        this._onSiblingReady,
      );
      win.addEventListener(DEVICE_CONFIG_SIBLING_READY_EVENT, this._onSiblingReady);
      this._siblingReadyWindow = win;
    }
    this._probeSiblingListener();
  }

  public override disconnectedCallback(): void {
    this._siblingReadyWindow?.removeEventListener(
      DEVICE_CONFIG_SIBLING_READY_EVENT,
      this._onSiblingReady,
    );
    this._siblingReadyWindow = null;
    this._bulkCopy.reset();
    this._alignOpen = false;
    this._pendingSwitch = null;
    this._outsidePointer.stop();
    this._popoutPosition.stop();
    this._escape.stop();
    super.disconnectedCallback();
  }

  protected override _normalizeConfig(raw: Record<string, unknown>): DeviceConfigHubCardConfig {
    return {
      type: cleanConfigString(raw.type),
      entry_id: cleanConfigString(raw.entry_id),
      show_header: cleanOptionalBoolean(raw.show_header),
      room_navigation_enabled: cleanOptionalBoolean(raw.room_navigation_enabled),
      language: cleanConfigString(raw.language),
    };
  }

  protected override _configResetAction(
    prevConfig: DeviceConfigHubCardConfig,
    nextConfig: DeviceConfigHubCardConfig,
    hadConfig: boolean,
  ): ConfigResetAction {
    if (hadConfig && prevConfig.entry_id !== nextConfig.entry_id) {
      return "clear";
    }
    return super._configResetAction(prevConfig, nextConfig, hadConfig);
  }

  protected override _wsParams(): Record<string, unknown> {
    const params: Record<string, unknown> = {
      language: resolveCardLang(this._widget.hass, this._config.language),
    };
    if (this._config.entry_id) {
      params.entry_id = this._config.entry_id;
    }
    return params;
  }

  protected override _onPayload(payload: DeviceConfigHubPayload): void {
    if (!payload.found || payload.units.length === 0) {
      this._selectedUnitKey = null;
      this._hasSiblingListener = false;
      this._pendingSwitch = null;
      this._alignOpen = false;
      this._alignRefKey = null;
      this._alignTargets = new Set();
      this._syncEscape();
      return;
    }

    const nextSelected = resolveSelectedUnitKey(payload.units, this._selectedUnitKey);
    this._selectedUnitKey = nextSelected;

    if (this._pendingSwitch && !findHubUnit(payload.units, this._pendingSwitch.toKey)) {
      this._pendingSwitch = null;
    }

    if (!payload.can_manage) {
      this._bulkCopy.reset();
      this._alignOpen = false;
    } else if (
      !this._bulkCopy.running &&
      (payload.gateway_connected === false || payload.units.length < 2)
    ) {
      this._alignOpen = false;
    }

    const nextRef = resolveSelectedUnitKey(payload.units, this._alignRefKey ?? nextSelected);
    this._alignRefKey = nextRef;

    if (this._alignTargets.size > 0) {
      const validKeys = new Set(
        resolveAlignTargets(payload.units, nextRef)
          .filter((t) => t.available)
          .map((t) => t.key),
      );
      const nextTargets = new Set<string>();
      for (const key of this._alignTargets) {
        if (validKeys.has(key)) nextTargets.add(key);
      }
      if (nextTargets.size !== this._alignTargets.size) {
        this._alignTargets = nextTargets;
      }
    }

    this._probeSiblingListener(payload);
    this._syncEscape();
  }

  private _t(key: DeviceConfigHubCardI18nKey, vars?: Record<string, string | number>): string {
    return tCard(DEVICE_CONFIG_HUB_CARD_I18N, this._lang(), key, vars);
  }

  private _common(key: CommonUiI18nKey, vars?: Record<string, string | number>): string {
    return tCard(COMMON_UI_I18N, this._lang(), key, vars);
  }

  private _isBusy(): boolean {
    return this._bulkCopy.running;
  }

  private _syncEscape(): void {
    const canEsc = this._pendingSwitch !== null || (this._alignOpen && !this._bulkCopy.running);
    if (!canEsc) {
      this._escape.stop();
      return;
    }
    this._escape.sync(true, (ev) => {
      ev.preventDefault();
      if (this._pendingSwitch !== null) {
        this._cancelPendingSwitch(this._pendingSwitch);
      } else {
        this._closeAlignPanel(true);
      }
    });
  }

  private _dispatchSelectUnit(detail: DeviceConfigSelectUnitDetail): {
    readonly prevented: boolean;
    readonly handled: boolean;
  } {
    const win = this.ownerDocument?.defaultView ?? window;
    const ev = new CustomEvent<DeviceConfigSelectUnitDetail>(DEVICE_CONFIG_SELECT_UNIT_EVENT, {
      detail,
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    win.dispatchEvent(ev);
    return {
      prevented: ev.defaultPrevented,
      handled: detail.handled === true,
    };
  }

  private _probeSiblingListener(data: DeviceConfigHubPayload | null = this._widget.data): boolean {
    if (!this.isConnected || !data?.found || data.units.length === 0) {
      this._hasSiblingListener = false;
      return false;
    }
    const selectedKey =
      resolveSelectedUnitKey(data.units, this._selectedUnitKey) ?? data.units[0].key;
    const probeDetail: DeviceConfigSelectUnitDetail = {
      unitKey: selectedKey,
      entryId: data.entry_id,
      force: false,
      checkOnly: true,
      handled: false,
    };
    const probe = this._dispatchSelectUnit(probeDetail);
    const hasSibling = probe.handled || probe.prevented;
    this._hasSiblingListener = hasSibling;
    return hasSibling;
  }

  private _selectUnit(unit: DeviceConfigHubUnitPayload, data: DeviceConfigHubPayload): void {
    if (this._isBusy()) return;
    const entryId = data.entry_id;

    // Phase 1: probe synced sibling cards without mutating any sibling yet so a
    // clean sibling never switches before a dirty sibling can cancel the switch.
    const probeDetail: DeviceConfigSelectUnitDetail = {
      unitKey: unit.key,
      entryId,
      force: false,
      checkOnly: true,
      handled: false,
    };
    const probe = this._dispatchSelectUnit(probeDetail);
    this._hasSiblingListener = probe.handled || probe.prevented;

    if (probe.prevented) {
      const currentUnit = findHubUnit(data.units, this._selectedUnitKey) ?? unit;
      const fromName = cleanConfigString(probeDetail.blockedByUnitName) ?? currentUnit.name;
      this._pendingSwitch = {
        fromKey: currentUnit.key,
        fromName,
        toKey: unit.key,
        toName: unit.name,
        entryId,
      };
      this._syncEscape();
      focusShadowElement(this, [".dc-discard-cancel", ".dc-discard-confirm"]);
      return;
    }

    this._pendingSwitch = null;

    if (probe.handled) {
      // Phase 2: commit selection across all listening sibling cards together.
      this._dispatchSelectUnit({
        unitKey: unit.key,
        entryId,
        force: false,
        handled: false,
      });
      this._selectedUnitKey = unit.key;
      this._statusAnnouncement = this._t("selected_unit_hint", { unit: unit.name });
      this._syncEscape();
      return;
    }

    // Standalone hub card (no sibling consumer listening): keep selection local,
    // navigate to the room subview when permitted, or fall back to more-info.
    this._selectedUnitKey = unit.key;
    this._syncEscape();
    if (
      this._config.room_navigation_enabled !== false &&
      canNavigateRoom(unit.room_path, this._config.room_navigation_enabled)
    ) {
      navigateToLovelacePath(unit.room_path, { host: this });
    } else if (unit.entity_id) {
      dispatchMoreInfo(this, unit.entity_id);
    }
  }

  private _confirmDiscardAndSwitch(pending: PendingUnitSwitch): void {
    this._pendingSwitch = null;
    this._dispatchSelectUnit({
      unitKey: pending.toKey,
      entryId: pending.entryId,
      force: true,
      handled: false,
    });
    this._selectedUnitKey = pending.toKey;
    this._statusAnnouncement = this._t("selected_unit_hint", { unit: pending.toName });
    this._syncEscape();
    focusShadowElement(this, [
      `button.dc-row-btn[data-unit-key="${pending.toKey}"]`,
      "button.dc-row-btn",
    ]);
  }

  private _cancelPendingSwitch(pending: PendingUnitSwitch): void {
    this._pendingSwitch = null;
    this._syncEscape();
    focusShadowElement(this, [
      `button.dc-row-btn[data-unit-key="${pending.toKey}"]`,
      `button.dc-row-btn[data-unit-key="${pending.fromKey}"]`,
      "button.dc-row-btn",
    ]);
  }

  private _dismissActionError(): void {
    const restoreFocus = Boolean(this.shadowRoot?.activeElement?.closest(".dc-action-error"));
    this._actionError = null;
    if (restoreFocus) {
      focusShadowElement(this, [".dc-align-toggle", "button.dc-row-btn"]);
    }
  }

  private _allUnitsInitializing(data: DeviceConfigHubPayload): boolean {
    return (
      data.gateway_connected !== false &&
      data.initializing === true &&
      data.units.length > 0 &&
      data.units.every((u) => !u.available && u.initializing === true)
    );
  }

  private _toggleAlignPanel(data: DeviceConfigHubPayload): void {
    if (this._alignOpen) {
      this._closeAlignPanel(false);
      return;
    }
    if (data.gateway_connected === false || this._allUnitsInitializing(data)) return;
    const refKey = resolveSelectedUnitKey(data.units, this._selectedUnitKey);
    this._alignRefKey = refKey;
    this._alignIncludeSettings = true;
    this._alignIncludeSchedule = true;
    this._alignTargets = new Set(
      resolveAlignTargets(data.units, refKey)
        .filter((t) => t.available)
        .map((t) => t.key),
    );
    this._actionError = null;
    this._alignOpen = true;
    this._syncEscape();
    focusShadowElement(this, `#${this._uid}-align-ref`);
  }

  private _closeAlignPanel(restoreFocus: boolean): void {
    this._alignOpen = false;
    this._syncEscape();
    if (restoreFocus) {
      focusShadowElement(this, [".dc-align-toggle", "button.dc-row-btn"]);
    }
  }

  private _onAlignRefChange(data: DeviceConfigHubPayload, nextRefKey: string): void {
    this._alignRefKey = nextRefKey;
    this._alignTargets = new Set(
      resolveAlignTargets(data.units, nextRefKey)
        .filter((t) => t.available)
        .map((t) => t.key),
    );
  }

  private _toggleAlignTarget(key: string): void {
    const next = new Set(this._alignTargets);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    this._alignTargets = next;
  }

  private _cancelAlign(): void {
    this._bulkCopy.cancel();
  }

  private async _runAlign(data: DeviceConfigHubPayload): Promise<void> {
    const hass = this._widget.hass;
    const refUnit = findHubUnit(data.units, this._alignRefKey);
    if (
      !hass ||
      !data.can_manage ||
      data.gateway_connected === false ||
      !refUnit ||
      this._isBusy()
    ) {
      return;
    }

    const targetInfos = resolveAlignTargets(data.units, refUnit.key).filter(
      (t) => t.available && this._alignTargets.has(t.key),
    );
    if (targetInfos.length === 0 || (!this._alignIncludeSettings && !this._alignIncludeSchedule)) {
      return;
    }

    const lang = this._lang();
    const includeSettings = this._alignIncludeSettings;
    const includeSchedule = this._alignIncludeSchedule;
    this._actionError = null;
    this._syncEscape();

    const result = await this._bulkCopy.run(targetInfos, async (target, ctx) => {
      this._statusAnnouncement = this._t("align_progress", {
        done: formatInteger(this._bulkCopy.currentStep, lang),
        total: formatInteger(targetInfos.length, lang),
      });
      const activeHass = this._widget.hass;
      if (!activeHass) {
        return { ...EMPTY_STEP_INSPECTION, cancelledMidStep: true };
      }

      let settingsInspection: BulkCopyStepInspection | null = null;
      if (includeSettings) {
        const resp = await activeHass.callWS<unknown>(
          buildAlignSettingsPayload(refUnit.key, target.key, data.entry_id, lang),
        );
        settingsInspection = inspectCopyDeviceSettingsResponse(resp);
        if (includeSchedule && ctx.isCancelled()) {
          return { ...settingsInspection, cancelledMidStep: true };
        }
      }

      let scheduleInspection: BulkCopyStepInspection | null = null;
      if (includeSchedule) {
        try {
          const resp = await activeHass.callWS<unknown>(
            buildAlignSchedulePayload(refUnit.key, target.key, data.entry_id, lang),
          );
          scheduleInspection = inspectCopyScheduleResponse(resp);
        } catch (err: unknown) {
          if (settingsInspection) {
            throw new PartialTargetCopyError(err);
          }
          throw err;
        }
      }

      return mergeStepInspections(settingsInspection, scheduleInspection);
    });

    this._syncEscape();
    if (result.outcome === "reset" || !this.isConnected) return;

    if (result.outcome === "error") {
      const errMsg = formatBulkCopyError(result, lang);
      this._actionError = errMsg;
      showToast(errMsg, { kind: "error", host: this, lang });
      return;
    }

    const toast = resolveBulkCopyToast(result, lang, {
      success: (count) =>
        count === 1
          ? this._t("toast_aligned_one", { unit: refUnit.name })
          : this._t("toast_aligned", {
              count: formatInteger(count, lang),
              unit: refUnit.name,
            }),
      cancelled: (done, total) =>
        this._t("toast_align_cancelled", {
          done: formatInteger(done, lang),
          total: formatInteger(total, lang),
        }),
    });
    if (toast) {
      this._statusAnnouncement = toast.message;
      if (result.outcome === "success" || result.outcome === "partial_warnings") {
        this._alignOpen = false;
      }
      showToast(toast.message, { kind: toast.kind, host: this, lang });
    }
    if (!this._widget.isSubscribed) {
      void this._widget.refresh();
    }
  }

  private _renderHeader(data: DeviceConfigHubPayload): TemplateResult | typeof nothing {
    if (this._config.show_header === false) return nothing;
    const lang = this._lang();
    const unitCount = data.units.length;
    const hasOffline = data.units.some((u) => !u.available && u.initializing !== true);
    const gatewayOffline = data.gateway_connected === false;
    const allUnitsInitializing = this._allUnitsInitializing(data);

    const subtitle =
      unitCount === 1
        ? this._t("subtitle_units_one")
        : this._t("subtitle_units", { count: formatInteger(unitCount, lang) });

    const badgeTone: IconBadgeTone = gatewayOffline
      ? "error"
      : allUnitsInitializing
        ? "off"
        : hasOffline
          ? "warn"
          : "primary";

    const statusChip = gatewayOffline
      ? html`
          <span class="mv-chip is-compact is-error">
            <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
            <span>${this._common("gateway_offline")}</span>
          </span>
        `
      : allUnitsInitializing
        ? html`
            <span class="mv-chip is-compact is-muted" title=${this._t("initializing_hint")}>
              <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
              <span>${this._common("initializing")}</span>
            </span>
          `
        : nothing;

    return renderCardHeader({
      icon: "mdi:tune-variant",
      badgeTone,
      title: this._t("title"),
      titleSuffix: html`<span class="mv-chip is-compact is-muted">${subtitle}</span>`,
      heading: true,
      trailing: statusChip,
    });
  }

  private _renderAdminToolbar(data: DeviceConfigHubPayload): TemplateResult | typeof nothing {
    if (!data.can_manage || data.units.length < 2) return nothing;
    const busy = this._isBusy();
    const gatewayOffline = data.gateway_connected === false;
    const allUnitsInitializing = this._allUnitsInitializing(data);
    const bulkBlocked = gatewayOffline || allUnitsInitializing;
    const bulkHint = gatewayOffline
      ? this._t("gateway_offline_hint")
      : allUnitsInitializing
        ? this._t("initializing_hint")
        : nothing;
    const alignPanelId = `${this._uid}-align-panel`;
    return html`
      <div class="dc-toolbar">
        <div class="dc-toolbar-actions">
          <div class="dc-align-anchor" data-menu="align">
            <button
              type="button"
              class="mv-btn-tonal dc-toolbar-btn dc-align-toggle ${this._alignOpen ? "is-active" : ""}"
              ?disabled=${busy || bulkBlocked}
              title=${bulkHint}
              aria-expanded=${this._alignOpen ? "true" : "false"}
              aria-controls=${this._alignOpen ? alignPanelId : nothing}
              @click=${() => this._toggleAlignPanel(data)}
            >
              <ha-icon icon="mdi:content-copy" aria-hidden="true"></ha-icon>
              <span>${this._t("btn_align")}</span>
            </button>
            ${this._renderAlignPanel(data)}
          </div>
        </div>
      </div>
    `;
  }

  private _renderDiscardConfirmBar(): TemplateResult | typeof nothing {
    const pending = this._pendingSwitch;
    if (!pending) return nothing;
    const promptId = `${this._uid}-discard-prompt`;
    return html`
      <div
        class="mv-confirm-bar is-warn dc-discard-bar"
        role="region"
        aria-labelledby=${promptId}
        @keydown=${(ev: KeyboardEvent) => {
          if (ev.key === "Escape" && !ev.defaultPrevented) {
            ev.preventDefault();
            this._cancelPendingSwitch(pending);
          }
        }}
      >
        <p id=${promptId} class="dc-confirm-text">
          ${this._t("discard_unsaved_prompt", {
            unit: pending.fromName,
            target: pending.toName,
          })}
        </p>
        <div class="mv-confirm-actions">
          <button
            type="button"
            class="mv-btn-tonal dc-discard-cancel"
            @click=${() => this._cancelPendingSwitch(pending)}
          >
            <span>${this._common("cancel")}</span>
          </button>
          <button
            type="button"
            class="mv-btn-primary dc-discard-confirm"
            @click=${() => this._confirmDiscardAndSwitch(pending)}
          >
            <span>${this._t("discard_unsaved_confirm")}</span>
          </button>
        </div>
      </div>
    `;
  }

  private _renderAlignPanel(data: DeviceConfigHubPayload): TemplateResult | typeof nothing {
    if (!this._alignOpen || !data.can_manage || data.units.length < 2) return nothing;
    const lang = this._lang();
    const refUnit = findHubUnit(data.units, this._alignRefKey) ?? data.units[0];
    const targets = resolveAlignTargets(data.units, refUnit.key);
    const selectedAvailableCount = targets.filter(
      (t) => t.available && this._alignTargets.has(t.key),
    ).length;
    const hasScope = this._alignIncludeSettings || this._alignIncludeSchedule;
    const alignRunning = this._bulkCopy.running;
    const alignCancelling = this._bulkCopy.cancelling;
    const canStart =
      !alignRunning && data.gateway_connected !== false && hasScope && selectedAvailableCount > 0;
    const panelId = `${this._uid}-align-panel`;
    const refSelectId = `${this._uid}-align-ref`;

    const startLabel =
      selectedAvailableCount === 1
        ? this._t("align_start_btn_one")
        : this._t("align_start_btn", {
            count: formatInteger(selectedAvailableCount, lang),
          });

    const progressText = this._t("align_progress", {
      done: formatInteger(Math.max(1, this._bulkCopy.currentStep), lang),
      total: formatInteger(Math.max(1, this._bulkCopy.total), lang),
    });

    const hasCompatWarning =
      this._alignIncludeSchedule && targets.some((t) => t.scheduleCompatibilityWarning);

    return html`
      <div id=${panelId} class="dc-align-panel" role="region" aria-label=${this._t("btn_align")}>
        <div class="dc-align-head">
          <h3 class="dc-align-title">
            ${this._t("align_panel_title", { unit: refUnit.name })}
          </h3>
          <button
            type="button"
            class="mv-icon-btn dc-align-close"
            aria-label=${this._common("close")}
            title=${this._common("close")}
            ?disabled=${alignRunning}
            @click=${() => this._closeAlignPanel(true)}
          >
            <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
          </button>
        </div>

        <div class="dc-align-controls">
          <div class="dc-align-select-wrap">
            <label class="dc-align-label" for=${refSelectId}>${this._t("col_room")}</label>
            <select
              id=${refSelectId}
              class="mv-select dc-align-select"
              ?disabled=${alignRunning}
              .value=${refUnit.key}
              @change=${(ev: Event) => {
                const value = (ev.target as HTMLSelectElement).value;
                this._onAlignRefChange(data, value);
              }}
            >
              ${data.units.map(
                (unit) => html`
                  <option value=${unit.key} ?selected=${unit.key === refUnit.key}>
                    ${unit.name} (${unit.profile_label})
                  </option>
                `,
              )}
            </select>
          </div>

          <div class="dc-align-group">
            <span class="dc-align-label">${this._t("align_scope_label")}</span>
            <div class="dc-align-scopes" role="group" aria-label=${this._t("align_scope_label")}>
            <button
              type="button"
              class="mv-chip dc-scope-chip"
              aria-pressed=${this._alignIncludeSettings ? "true" : "false"}
              ?disabled=${alignRunning}
              @click=${() => {
                this._alignIncludeSettings = !this._alignIncludeSettings;
              }}
            >
              ${
                this._alignIncludeSettings
                  ? html`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>`
                  : nothing
              }
              <span>${this._t("align_include_settings")}</span>
            </button>
            <button
              type="button"
              class="mv-chip dc-scope-chip"
              aria-pressed=${this._alignIncludeSchedule ? "true" : "false"}
              ?disabled=${alignRunning}
              @click=${() => {
                this._alignIncludeSchedule = !this._alignIncludeSchedule;
              }}
            >
              ${
                this._alignIncludeSchedule
                  ? html`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>`
                  : nothing
              }
              <span>${this._t("align_include_schedule")}</span>
            </button>
          </div>
          </div>
        </div>

        <div class="dc-align-group">
          <span class="dc-align-label">${this._t("align_targets_label")}</span>
          <div class="dc-align-targets" role="group" aria-label=${this._t("align_targets_label")}>
          ${targets.map((target) => {
            const selected = target.available && this._alignTargets.has(target.key);
            const showCompatWarn =
              this._alignIncludeSchedule && target.scheduleCompatibilityWarning;
            return html`
              <button
                type="button"
                class="mv-chip dc-target-chip"
                data-align-target=${target.key}
                aria-pressed=${selected ? "true" : "false"}
                title=${
                  showCompatWarn
                    ? this._t("align_compat_unit_tooltip", { profile: target.profileLabel })
                    : nothing
                }
                ?disabled=${alignRunning || !target.available}
                @click=${() => this._toggleAlignTarget(target.key)}
              >
                ${
                  selected ? html`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>` : nothing
                }
                <span>${target.name}</span>
                ${
                  showCompatWarn
                    ? html`
                        <ha-icon
                          class="dc-compat-icon"
                          icon="mdi:alert-outline"
                          aria-hidden="true"
                        ></ha-icon>
                        <span class="mv-sr-only">(${target.profileLabel})</span>
                      `
                    : nothing
                }
                ${
                  !target.available
                    ? html`<span class="mv-sr-only">(${this._common("unavailable")})</span>`
                    : nothing
                }
              </button>
            `;
          })}
          </div>
          ${
            hasCompatWarning
              ? html`<p class="dc-compat-note">${this._t("align_compat_warning")}</p>`
              : nothing
          }
        </div>

        ${
          alignRunning
            ? html`
                <div class="dc-align-progress-wrap">
                  <progress
                    class="dc-align-progress"
                    max=${Math.max(1, this._bulkCopy.total)}
                    value=${this._bulkCopy.done}
                    aria-label=${progressText}
                  ></progress>
                  <div class="dc-align-progress-row">
                    <p class="dc-align-progress-text">${progressText}</p>
                    <button
                      type="button"
                      class="mv-btn-tonal dc-align-cancel"
                      ?disabled=${alignCancelling}
                      @click=${() => this._cancelAlign()}
                    >
                      <span>${alignCancelling ? this._common("cancelling") : this._common("cancel")}</span>
                    </button>
                  </div>
                </div>
              `
            : html`
                <div class="dc-align-footer">
                  <button
                    type="button"
                    class="mv-btn-primary dc-align-start"
                    ?disabled=${!canStart}
                    @click=${() => void this._runAlign(data)}
                  >
                    <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
                    <span>${startLabel}</span>
                  </button>
                </div>
              `
        }
      </div>
    `;
  }

  private _renderDataCellValue(text: string, synced: boolean, differs = false): TemplateResult {
    return html`
      <span class="dc-cell-value ${synced ? "" : "is-muted"} ${differs ? "is-diff" : ""}">
        ${differs ? html`<span class="dc-diff-dot" aria-hidden="true"></span>` : nothing}
        <span>${text}</span>
        ${differs ? html`<span class="mv-sr-only"> (${this._t("diff_badge")})</span>` : nothing}
      </span>
    `;
  }

  private _renderScheduleCellValue(
    unit: DeviceConfigHubUnitPayload,
    differs = false,
  ): TemplateResult {
    const formatted = formatScheduleCell(unit, this._lang());
    const toneCls = chipToneClass(formatted.tone);
    return html`
      <span class="dc-cell-value ${differs ? "is-diff" : ""}">
        ${differs ? html`<span class="dc-diff-dot" aria-hidden="true"></span>` : nothing}
        <span class="mv-chip is-compact${toneCls}">${formatted.text}</span>
        ${differs ? html`<span class="mv-sr-only"> (${this._t("diff_badge")})</span>` : nothing}
      </span>
    `;
  }

  private _renderMatrixRow(
    unit: DeviceConfigHubUnitPayload,
    data: DeviceConfigHubPayload,
    colLabels: Readonly<Record<HubColumnKey | "sync", string>>,
  ): TemplateResult {
    const lang = this._lang();
    const selected = !this._isEmbedded() && unit.key === this._selectedUnitKey;
    const presets = formatPresetsCell(unit, lang);
    const intensive = formatIntensiveCell(unit, lang);
    const standby = formatStandbyCell(unit, lang);
    const syncStatus = formatSyncStatusCell(unit, lang, data.gateway_connected === false);

    const busy = this._isBusy();
    const isInitializing =
      !unit.available && unit.initializing === true && data.gateway_connected !== false;
    const rowClasses = ["dc-row"];
    if (selected) rowClasses.push("is-selected");
    if (!unit.available && !isInitializing) rowClasses.push("is-offline");
    if (busy) rowClasses.push("is-busy");

    const onRowClick = (ev: MouseEvent): void => {
      if (this._isBusy()) return;
      const target = ev.target as HTMLElement | null;
      if (target?.closest("button.dc-row-btn")) return;
      this._selectUnit(unit, data);
    };

    const presetsDiff = isDifferingColumn(unit, "presets");
    const intensiveDiff = isDifferingColumn(unit, "intensive");
    const scheduleDiff = isDifferingColumn(unit, "schedule");
    const standbyDiff = isDifferingColumn(unit, "standby");
    const diffTip = this._t("diff_tooltip");

    return html`
      <tr
        class=${rowClasses.join(" ")}
        data-unit-key=${unit.key}
        @click=${onRowClick}
      >
        <th scope="row" class="dc-room-cell">
          <div class="dc-room-stack">
            <button
              type="button"
              class="dc-row-btn"
              data-unit-key=${unit.key}
              aria-pressed=${selected ? "true" : "false"}
              aria-label=${this._t("row_select_aria", { unit: unit.name })}
              ?disabled=${busy}
              @click=${() => this._selectUnit(unit, data)}
            >
              <span class="dc-room-name">${unit.name}</span>
              <ha-icon
                class="mv-drill-icon dc-row-chevron"
                icon="mdi:chevron-right"
                aria-hidden="true"
              ></ha-icon>
            </button>
            <div class="dc-room-meta">
              <span class="dc-profile-label">${unit.profile_label}</span>
              ${
                unit.differs_from_majority
                  ? html`
                      <span class="dc-diff-chip" title=${diffTip}>
                        <span class="dc-diff-dot" aria-hidden="true"></span>
                        <span>${this._t("diff_badge")}</span>
                      </span>
                    `
                  : nothing
              }
            </div>
          </div>
        </th>
        <td
          class="dc-cell ${presetsDiff ? "is-diff" : ""}"
          data-label=${colLabels.presets}
          title=${presetsDiff ? diffTip : nothing}
        >
          ${this._renderDataCellValue(presets.text, presets.synced, presetsDiff)}
        </td>
        <td
          class="dc-cell ${intensiveDiff ? "is-diff" : ""}"
          data-label=${colLabels.intensive}
          title=${intensiveDiff ? diffTip : nothing}
        >
          ${this._renderDataCellValue(intensive.text, intensive.synced, intensiveDiff)}
        </td>
        <td
          class="dc-cell ${scheduleDiff ? "is-diff" : ""}"
          data-label=${colLabels.schedule}
          title=${scheduleDiff ? diffTip : nothing}
        >
          ${this._renderScheduleCellValue(unit, scheduleDiff)}
        </td>
        <td
          class="dc-cell ${standbyDiff ? "is-diff" : ""}"
          data-label=${colLabels.standby}
          title=${standbyDiff ? diffTip : nothing}
        >
          ${this._renderDataCellValue(standby.text, standby.synced, standbyDiff)}
        </td>
        <td class="dc-cell" data-label=${colLabels.sync}>
          ${
            syncStatus.isOffline
              ? html`<span class="mv-chip is-compact is-error">${syncStatus.text}</span>`
              : syncStatus.isInitializing
                ? html`
                    <span class="mv-chip is-compact is-muted">
                      <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                      <span>${syncStatus.text}</span>
                    </span>
                  `
                : syncStatus.isMuted
                  ? html`<span class="dc-cell-value is-muted">${syncStatus.text}</span>`
                  : html`
                      <span class="dc-sync-cell">
                        <ha-icon
                          class="dc-sync-icon ${syncStatus.isComplete ? "is-complete" : "is-pending"}"
                          icon=${syncStatus.isComplete ? "mdi:check-circle-outline" : "mdi:progress-clock"}
                          aria-hidden="true"
                        ></ha-icon>
                        <span>${syncStatus.text}</span>
                      </span>
                    `
          }
        </td>
      </tr>
    `;
  }

  private _renderMatrix(data: DeviceConfigHubPayload): TemplateResult {
    const colLabels = {
      room: this._t("col_room"),
      presets: this._t("col_presets"),
      intensive: this._t("col_intensive"),
      schedule: this._t("col_schedule"),
      standby: this._t("col_standby"),
      sync: this._t("col_sync"),
    } as const;

    return html`
      <div
        class="dc-table-wrap"
        tabindex="0"
        role="region"
        aria-label=${this._t("title")}
      >
        <table class="dc-table">
          <thead>
            <tr>
              <th scope="col">${colLabels.room}</th>
              <th scope="col">${colLabels.presets}</th>
              <th scope="col">${colLabels.intensive}</th>
              <th scope="col">${colLabels.schedule}</th>
              <th scope="col">${colLabels.standby}</th>
              <th scope="col">${colLabels.sync}</th>
            </tr>
          </thead>
          <tbody>
            ${data.units.map((unit) => this._renderMatrixRow(unit, data, colLabels))}
          </tbody>
        </table>
      </div>
    `;
  }

  private _isEmbedded(): boolean {
    return this.hasAttribute("data-mv-embedded");
  }

  protected override render(): TemplateResult {
    const lang = this._lang();
    const { data, loading, error } = this._widget;
    if (!data?.found) {
      return renderCardChromeState({
        loading,
        hasData: false,
        error,
        lang,
        skeletonHeights: [24, 56, 56, 56],
        onRetry: this._widget.retry,
        emptyIcon: "mdi:tune-variant",
        errorFirst: true,
      });
    }

    const selectedUnit = findHubUnit(data.units, this._selectedUnitKey);
    const gatewayOffline = data.gateway_connected === false;
    const allUnitsInitializing = this._allUnitsInitializing(data);
    const showHeaderlessAlert =
      this._config.show_header === false && (gatewayOffline || allUnitsInitializing);

    return html`
      <ha-card>
        ${this._renderHeader(data)}
        <div class="dc-wrap">
          ${renderPostLoadErrorBanner(
            error,
            this._common("retry"),
            this._widget.retry,
            "dc-post-error",
          )}
          ${renderLiveRegion({
            content: this._actionError
              ? renderDismissibleErrorBox(
                  this._actionError,
                  this._common("close"),
                  () => this._dismissActionError(),
                  null,
                )
              : nothing,
            role: "alert",
            politeness: "assertive",
            extraClass: "dc-action-error",
          })}
          ${renderLiveRegion({
            content: this._statusAnnouncement
              ? html`<span class="mv-sr-only">${this._statusAnnouncement}</span>`
              : nothing,
            role: "status",
            politeness: "polite",
            extraClass: "dc-status-live",
          })}
          <div
            class="mv-alert-stack dc-offline-alert ${showHeaderlessAlert ? "" : "is-empty"}"
            role="status"
            aria-live="polite"
          >
            ${
              showHeaderlessAlert
                ? gatewayOffline
                  ? renderAlertRow({
                      severity: "error",
                      icon: "mdi:lan-disconnect",
                      title: this._common("gateway_offline"),
                      detail: this._t("gateway_offline_hint"),
                    })
                  : renderAlertRow({
                      severity: "info",
                      icon: "mdi:progress-clock",
                      title: this._common("initializing"),
                      detail: this._t("initializing_hint"),
                    })
                : nothing
            }
          </div>
          ${this._renderAdminToolbar(data)}
          ${this._renderDiscardConfirmBar()}
          ${
            data.units.length > 0
              ? this._renderMatrix(data)
              : renderEmptyState(this._common("no_units"), "mdi:tune-variant")
          }
          ${(() => {
            const diffCount = countDifferingUnits(data.units);
            if (diffCount <= 0) return nothing;
            const summary =
              diffCount === 1
                ? this._t("diffs_count_one")
                : this._t("diffs_count", { count: formatInteger(diffCount, lang) });
            return html`
              <p class="dc-diff-legend">
                <span class="dc-diff-dot" aria-hidden="true"></span>
                <span><strong>${summary}</strong> — ${this._t("diff_legend")}</span>
              </p>
            `;
          })()}
          ${
            selectedUnit && this._hasSiblingListener && !this._isEmbedded()
              ? html`
                  <p class="dc-selected-hint">
                    <ha-icon icon="mdi:information-outline" aria-hidden="true"></ha-icon>
                    <span>${this._t("selected_unit_hint", { unit: selectedUnit.name })}</span>
                  </p>
                `
              : nothing
          }
        </div>
      </ha-card>
    `;
  }
}
