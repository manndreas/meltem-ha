/**
 * Integration & Dashboard Settings Card (`custom:meltem-integration-settings-card`).
 *
 * Supports two layouts:
 * - `layout: "compact"` (default, standalone card): flat hairline Material 3
 *   disclosures for all 4 integration settings groups (Dashboard & Room Order,
 *   DIN 1946-6 & Building Physics, Filter Maintenance, Advanced & Gateway).
 * - `layout: "workspace"` (built-in Settings dashboard tab): full split-pane
 *   tree navigation combining Integration & Dashboard settings on the left with
 *   Devices & Schedules (`meltem-device-config-hub-card`, per-room
 *   `meltem-unit-settings-card` and `meltem-schedule-card` tabs) on the right.
 */

import { html, nothing, type TemplateResult } from "lit";

import type { PairingCompletedEventDetail } from "../../components/pairing_dialog.ts";
import { EscapeController } from "../../controllers/escape.ts";
import { OutsidePointerController } from "../../controllers/outside_pointer.ts";
import { WidgetDataController } from "../../controllers/widget_data.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
import {
  INTEGRATION_SETTINGS_CARD_I18N,
  type IntegrationSettingsCardI18nKey,
} from "../../generated/i18n/integration_settings.ts";
import { bindDialogLightDismiss, MV_DIALOG_SHELL_STYLES } from "../../shared/dialog_helper.ts";
import { loadDisclosureOpen, saveDisclosureOpen } from "../../shared/disclosure_state.ts";
import {
  DEVICE_CONFIG_SELECT_UNIT_EVENT,
  DEVICE_CONFIG_SIBLING_READY_EVENT,
  type DeviceConfigSelectUnitDetail,
  WS_COMMANDS,
} from "../../shared/ws_commands.ts";
import { MV_DIALOG_STYLES, MV_SWITCH_STYLES } from "../../styles/card_patterns.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_CONFIRM_BAR_STYLES,
  MV_DISCLOSURE_STYLES,
  MV_EXTERNAL_LINK_STYLES,
  MV_MENU_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import { showToast } from "../../toast.ts";
import type {
  DeviceConfigHubPayload,
  HassWebSocketMessage,
  HomeAssistant,
  IntegrationSettingsPayload,
  SetIntegrationSettingsResponsePayload,
} from "../../types.ts";
import {
  type ConfigResetAction,
  cleanConfigString,
  cleanOptionalBoolean,
  MeltemWidgetCard,
} from "../base_card.ts";
import {
  chipToneClass,
  renderActionErrorBox,
  renderAlertRow,
  renderCardChromeState,
  renderCardHeader,
  renderLiveRegion,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta } from "../meta.ts";
import { focusShadowElement, resolveCardLang, tCard } from "../shared.ts";
import type { MvEmbeddedCardHost } from "./embedded-card-host.ts";
import { isPairingActive, isPairingResumable, pairingFailureKey } from "./gateway-pairing-logic.ts";
import {
  type GatewayActionKind,
  type GatewayConfirmModalState,
  type GatewayManagementRenderContext,
  renderGatewayConfirmModal,
  renderReloadBanner,
  renderSupportFooter,
  resolveActivePairingBadge,
} from "./integration-settings-gateway.ts";
import {
  buildSettingsPatch,
  buildWorkspaceHash,
  computeDraftChanges,
  draftFromPayload,
  INTEGRATION_SETTINGS_SECTIONS,
  type IntegrationSettingsCardConfig,
  type IntegrationSettingsDraft,
  type IntegrationSettingsLayout,
  type IntegrationSettingsSectionId,
  isOlderServerTimestamp,
  isUnauthorizedSettingsError,
  listTemperatureSensors,
  mergeDraftWithPayload,
  moveRoomOrderItem,
  orderedDraftRooms,
  parseWorkspaceHash,
  validateIntegrationSettingsDraft,
} from "./integration-settings-logic.ts";
import {
  type IntegrationSettingsSectionContext,
  renderIntegrationSettingsSectionBody,
  renderSectionSummary,
  sectionIcon,
  sectionTitleKey,
} from "./integration-settings-sections.ts";
import { INTEGRATION_SETTINGS_STYLES } from "./integration-settings-styles.ts";
import {
  type EmbeddedDirtyChangeDetail,
  extractRoomKeyFromNode,
  isIntegrationSectionNode,
  type PendingWorkspaceDirtyGuard,
  parseWorkspaceRoomSubpage,
  renderAdminRequiredCard,
  renderSettingsWorkspace,
  resolveWorkspaceNode,
  type WorkspaceNodeId,
  type WorkspaceRoomSubpage,
} from "./integration-settings-workspace.ts";

let _instanceCounter = 0;

const _WS_DEVICES_BRANCH_KEY = "settings_workspace:devices_branch";
const _WS_NAV_STORAGE_KEY = "meltem_disclosure_v1:settings_workspace_nav";
const _WS_ROOM_TAB_STORAGE_KEY = "meltem_disclosure_v1:settings_workspace_room_tab";
const _RELOAD_HOLDOVER_MS = 10_000;

function _disclosureKey(sectionId: IntegrationSettingsSectionId): string {
  return `integration_settings:${sectionId}`;
}

function _initialExpandedSections(host?: Node | null): ReadonlySet<IntegrationSettingsSectionId> {
  const expanded = new Set<IntegrationSettingsSectionId>();
  for (const sectionId of INTEGRATION_SETTINGS_SECTIONS) {
    if (loadDisclosureOpen(_disclosureKey(sectionId), host) === true) {
      expanded.add(sectionId);
    }
  }
  return expanded;
}

function _readStorageString(key: string, host?: Node | null): string | null {
  try {
    const win = host?.ownerDocument?.defaultView ?? (typeof window !== "undefined" ? window : null);
    const val = win?.localStorage?.getItem(key);
    return val?.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

function _writeStorageString(key: string, value: string, host?: Node | null): void {
  try {
    const win = host?.ownerDocument?.defaultView ?? (typeof window !== "undefined" ? window : null);
    win?.localStorage?.setItem(key, value);
  } catch {
    // Ignore storage quota or sandbox restrictions.
  }
}

type PendingWorkspaceNav =
  | { readonly kind: "node"; readonly node: WorkspaceNodeId }
  | { readonly kind: "subpage"; readonly page: WorkspaceRoomSubpage }
  | {
      readonly kind: "hash";
      readonly node: WorkspaceNodeId;
      readonly page?: WorkspaceRoomSubpage;
    };

function _scopedStorageKey(baseKey: string, entryId: string | null | undefined): string {
  const clean = entryId?.trim();
  return clean ? `${baseKey}:${clean}` : baseKey;
}

function _normalizeLayout(raw: unknown): IntegrationSettingsLayout {
  return raw === "workspace" ? "workspace" : "compact";
}

export class MeltemIntegrationSettingsCard extends MeltemWidgetCard<
  IntegrationSettingsCardConfig,
  IntegrationSettingsPayload
> {
  protected static override _meta = cardMeta("meltem-integration-settings-card");

  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_CHIP_STYLES,
    MV_CONFIRM_BAR_STYLES,
    MV_DISCLOSURE_STYLES,
    MV_EXTERNAL_LINK_STYLES,
    MV_MENU_STYLES,
    MV_DIALOG_STYLES,
    MV_DIALOG_SHELL_STYLES,
    MV_SWITCH_STYLES,
    INTEGRATION_SETTINGS_STYLES,
  ];

  static override properties = {
    _draft: { state: true },
    _expandedSections: { state: true },
    _saving: { state: true },
    _actionError: { state: true },
    _reloadRecommended: { state: true },
    _activeNode: { state: true },
    _roomSubpage: { state: true },
    _roomMenuOpen: { state: true },
    _devicesExpanded: { state: true },
    _pairedUnitsExpanded: { state: true },
    _embeddedDirtyUnitKey: { state: true },
    _embeddedDirtySections: { state: true },
    _pendingNav: { state: true },
    _gatewayActionBusy: { state: true },
    _gatewayActionKind: { state: true },
    _gatewayActionError: { state: true },
    _gatewayConfirmModal: { state: true },
    _pairingDialogLoaded: { state: true },
    _pairingDialogOpen: { state: true },
  };

  private readonly _uid = `ig${++_instanceCounter}`;
  private readonly _hubWidget: WidgetDataController<DeviceConfigHubPayload>;
  private readonly _escape: EscapeController;
  private readonly _outsidePointer: OutsidePointerController;
  private _saveGen = 0;
  private _gatewayActionGen = 0;
  private _lastPayload: IntegrationSettingsPayload | null = null;
  private _draftBaseline: IntegrationSettingsPayload | null = null;
  private _lastValidPayload: IntegrationSettingsPayload | null = null;
  private _savedOverride: IntegrationSettingsPayload | null = null;
  private _unitSelectWindow: Window | null = null;
  private _beforeUnloadWindow: Window | null = null;
  private _reloadHoldoverUntilMs = 0;
  private _reloadHoldoverTimer: ReturnType<typeof setTimeout> | null = null;
  private _pairingWasResumable = false;
  private _pairingUserCollapsedWhileRunning = false;
  private _acknowledgedPairingFailureKey: string | null = null;
  private _pairingDialogLoadPromise: Promise<unknown> | null = null;
  private _hadSavedNav = false;
  private _didApplyInitialEmptyNav = false;
  private _boundConfirmDialog: HTMLDialogElement | null = null;
  private _unbindConfirmLightDismiss: (() => void) | null = null;

  declare private _draft: IntegrationSettingsDraft | null;
  declare private _expandedSections: ReadonlySet<IntegrationSettingsSectionId>;
  declare private _saving: boolean;
  declare private _actionError: string | null;
  declare private _reloadRecommended: boolean;
  declare private _activeNode: WorkspaceNodeId;
  declare private _roomSubpage: WorkspaceRoomSubpage;
  declare private _roomMenuOpen: boolean;
  declare private _devicesExpanded: boolean;
  declare private _pairedUnitsExpanded: boolean;
  declare private _embeddedDirtyUnitKey: string | null;
  declare private _embeddedDirtySections: ReadonlySet<string>;
  declare private _pendingNav: PendingWorkspaceNav | null;
  declare private _gatewayActionBusy: boolean;
  declare private _gatewayActionKind: GatewayActionKind | null;
  declare private _gatewayActionError: string | null;
  declare private _gatewayConfirmModal: GatewayConfirmModalState | null;
  declare private _pairingDialogLoaded: boolean;
  declare private _pairingDialogOpen: boolean;

  constructor() {
    super({
      subscribeType: WS_COMMANDS.subscribeIntegrationSettings,
      fallbackType: WS_COMMANDS.integrationSettings,
      initialConfig: {},
    });
    this._hubWidget = new WidgetDataController<DeviceConfigHubPayload>(this, {
      subscribeType: WS_COMMANDS.subscribeDeviceConfigHub,
      fallbackType: WS_COMMANDS.deviceConfigHub,
      getParams: () => this._wsParams(),
      getWatchKey: () => "",
    });
    this._escape = new EscapeController(this);
    this._outsidePointer = new OutsidePointerController(this);
    this._draft = null;
    this._expandedSections = new Set();
    this._saving = false;
    this._actionError = null;
    this._reloadRecommended = false;
    this._activeNode = "dashboard";
    this._roomSubpage = "keypad";
    this._roomMenuOpen = false;
    this._devicesExpanded = true;
    this._pairedUnitsExpanded = false;
    this._embeddedDirtyUnitKey = null;
    this._embeddedDirtySections = new Set();
    this._pendingNav = null;
    this._gatewayActionBusy = false;
    this._gatewayActionKind = null;
    this._gatewayActionError = null;
    this._gatewayConfirmModal = null;
    this._pairingDialogLoaded = false;
    this._pairingDialogOpen = false;
  }

  private _isWorkspace(): boolean {
    return this._config.layout === "workspace";
  }

  private _hostWindow(): Window | null {
    return this.ownerDocument?.defaultView ?? (typeof window !== "undefined" ? window : null);
  }

  private _embeddedHost(): MvEmbeddedCardHost | null {
    return this.shadowRoot?.querySelector<MvEmbeddedCardHost>("mv-embedded-card-host") ?? null;
  }

  private _hasIntegrationDraftChanges(): boolean {
    const data = this._resolvedData();
    if (!data?.found || !this._draft) return false;
    return computeDraftChanges(data, this._draft).count > 0;
  }

  private _hasEmbeddedUnsavedChanges(): boolean {
    return (
      this._embeddedDirtyUnitKey !== null || this._embeddedHost()?.hasUnsavedChanges() === true
    );
  }

  private _hasAnyUnsavedChanges(): boolean {
    return this._hasIntegrationDraftChanges() || this._hasEmbeddedUnsavedChanges();
  }

  private _wouldLoseDraftOnNodeSwitch(nextNode: WorkspaceNodeId): boolean {
    const data = this._resolvedData();
    const rooms = data?.found ? orderedDraftRooms(data, this._draft ?? draftFromPayload(data)) : [];
    const currentNode = resolveWorkspaceNode(this._activeNode, rooms);
    if (nextNode === currentNode) return false;
    if (isIntegrationSectionNode(currentNode) && this._hasIntegrationDraftChanges()) {
      return true;
    }
    if (extractRoomKeyFromNode(currentNode) !== null && this._hasEmbeddedUnsavedChanges()) {
      return true;
    }
    return false;
  }

  private _wouldLoseDraftOnSubpageSwitch(nextPage: WorkspaceRoomSubpage): boolean {
    if (nextPage === this._roomSubpage) return false;
    const crossingCardBoundary = (this._roomSubpage === "schedule") !== (nextPage === "schedule");
    return crossingCardBoundary && this._hasEmbeddedUnsavedChanges();
  }

  private readonly _handleBeforeUnload = (ev: BeforeUnloadEvent): void => {
    if (!this._hasAnyUnsavedChanges()) return;
    ev.preventDefault();
  };

  private _syncBeforeUnloadGuard(): void {
    const win = this._hostWindow();
    const shouldGuard = this.isConnected && this._hasAnyUnsavedChanges() && win !== null;
    if (shouldGuard && this._beforeUnloadWindow !== win) {
      this._detachBeforeUnloadGuard();
      win.addEventListener("beforeunload", this._handleBeforeUnload);
      this._beforeUnloadWindow = win;
    } else if (!shouldGuard) {
      this._detachBeforeUnloadGuard();
    }
  }

  private _detachBeforeUnloadGuard(): void {
    if (this._beforeUnloadWindow) {
      this._beforeUnloadWindow.removeEventListener("beforeunload", this._handleBeforeUnload);
      this._beforeUnloadWindow = null;
    }
  }

  private readonly _handleHashChange = (): void => {
    if (!this._isWorkspace()) return;
    const win = this._hostWindow();
    const parsed = parseWorkspaceHash(win?.location?.hash);
    if (!parsed) return;
    const data = this._resolvedData();
    const rooms = data?.found ? orderedDraftRooms(data, this._draft ?? draftFromPayload(data)) : [];
    const nextNode = resolveWorkspaceNode(parsed.node, rooms);
    const nextPage = parsed.subpage ? parseWorkspaceRoomSubpage(parsed.subpage) : undefined;
    if (
      this._wouldLoseDraftOnNodeSwitch(nextNode) ||
      (nextNode === resolveWorkspaceNode(this._activeNode, rooms) &&
        nextPage !== undefined &&
        this._wouldLoseDraftOnSubpageSwitch(nextPage))
    ) {
      this._pendingNav = { kind: "hash", node: nextNode, page: nextPage };
      focusShadowElement(this, [".ig-ws-dirty-stay", ".ig-ws-dirty-discard"]);
      return;
    }
    this._commitWorkspaceNode(nextNode, false);
    if (nextPage !== undefined) {
      this._commitRoomSubpage(nextPage, false);
    }
  };

  private readonly _handleSelectUnitEvent = (ev: Event): void => {
    if (!this._isWorkspace()) return;
    const customEv = ev as CustomEvent<DeviceConfigSelectUnitDetail>;
    const detail = customEv.detail;
    if (!detail?.unitKey) return;
    const expectedEntry = this._config.entry_id ?? this._widget.data?.entry_id ?? null;
    if (expectedEntry && detail.entryId && detail.entryId !== expectedEntry) return;
    const nextNode: WorkspaceNodeId = `room:${detail.unitKey}`;
    detail.handled = true;
    if (detail.checkOnly) {
      if (!detail.force && this._wouldLoseDraftOnNodeSwitch(nextNode)) {
        ev.preventDefault();
      }
      return;
    }
    if (detail.force) {
      this._discardActiveViewDrafts();
      this._commitWorkspaceNode(nextNode, true);
    } else {
      this._selectWorkspaceNode(nextNode);
    }
  };

  private _syncWorkspaceWindowListener(): void {
    const win = this._hostWindow();
    const shouldListen = this.isConnected && this._isWorkspace() && win !== null;
    if (shouldListen && this._unitSelectWindow !== win) {
      this._detachWorkspaceWindowListener();
      win.addEventListener(DEVICE_CONFIG_SELECT_UNIT_EVENT, this._handleSelectUnitEvent);
      win.addEventListener("hashchange", this._handleHashChange);
      this._unitSelectWindow = win;
      win.dispatchEvent(new CustomEvent(DEVICE_CONFIG_SIBLING_READY_EVENT));
    } else if (!shouldListen) {
      this._detachWorkspaceWindowListener();
    }
  }

  private _detachWorkspaceWindowListener(): void {
    if (this._unitSelectWindow) {
      this._unitSelectWindow.removeEventListener(
        DEVICE_CONFIG_SELECT_UNIT_EVENT,
        this._handleSelectUnitEvent,
      );
      this._unitSelectWindow.removeEventListener("hashchange", this._handleHashChange);
      this._unitSelectWindow = null;
    }
  }

  private _storageEntryId(): string | null {
    return this._config.entry_id ?? this._widget.data?.entry_id ?? null;
  }

  private _syncUrlHash(node: WorkspaceNodeId, subpage: WorkspaceRoomSubpage): void {
    if (!this._isWorkspace()) return;
    const win = this._hostWindow();
    if (!win?.history?.replaceState || !win.location) return;
    const targetHash = buildWorkspaceHash(node, node.startsWith("room:") ? subpage : undefined);
    if (win.location.hash === targetHash) return;
    try {
      win.history.replaceState(
        win.history.state,
        "",
        `${win.location.pathname}${win.location.search}${targetHash}`,
      );
    } catch {
      // Ignore sandboxed/opaque origin history restrictions.
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const initialExpanded = new Set(_initialExpandedSections(this));
    if (this._pairingWasResumable && !this._pairingUserCollapsedWhileRunning) {
      initialExpanded.add("advanced");
    }
    this._expandedSections = initialExpanded;
    const savedBranch = loadDisclosureOpen(_WS_DEVICES_BRANCH_KEY, this);
    this._devicesExpanded = savedBranch !== false;
    const entryId = this._storageEntryId();
    const savedTab =
      _readStorageString(_scopedStorageKey(_WS_ROOM_TAB_STORAGE_KEY, entryId), this) ??
      _readStorageString(_WS_ROOM_TAB_STORAGE_KEY, this);
    this._roomSubpage = parseWorkspaceRoomSubpage(savedTab);
    const parsedHash = this._isWorkspace()
      ? parseWorkspaceHash(this._hostWindow()?.location?.hash)
      : null;
    if (parsedHash) {
      this._hadSavedNav = true;
      this._activeNode = parsedHash.node as WorkspaceNodeId;
      if (parsedHash.subpage) {
        this._roomSubpage = parseWorkspaceRoomSubpage(parsedHash.subpage);
      }
    } else {
      const savedNav =
        _readStorageString(_scopedStorageKey(_WS_NAV_STORAGE_KEY, entryId), this) ??
        _readStorageString(_WS_NAV_STORAGE_KEY, this);
      this._hadSavedNav = savedNav !== null;
      if (savedNav) {
        this._activeNode = savedNav as WorkspaceNodeId;
      }
    }
    this._syncWorkspaceWindowListener();
    this._syncBeforeUnloadGuard();
  }

  override disconnectedCallback(): void {
    this._roomMenuOpen = false;
    this._pendingNav = null;
    this._embeddedDirtyUnitKey = null;
    this._embeddedDirtySections = new Set();
    this._escape.stop();
    this._outsidePointer.stop();
    this._detachConfirmLightDismiss();
    this._detachWorkspaceWindowListener();
    this._detachBeforeUnloadGuard();
    this._resetTransientGatewayState(false);
    this._clearReloadHoldover();
    super.disconnectedCallback();
  }

  private _detachConfirmLightDismiss(): void {
    this._unbindConfirmLightDismiss?.();
    this._unbindConfirmLightDismiss = null;
    this._boundConfirmDialog = null;
  }

  private _syncConfirmLightDismiss(dialog: HTMLDialogElement | null): void {
    if (dialog === this._boundConfirmDialog) return;
    this._detachConfirmLightDismiss();
    if (!dialog) return;
    this._boundConfirmDialog = dialog;
    this._unbindConfirmLightDismiss = bindDialogLightDismiss(
      dialog,
      () => this._closeGatewayConfirmModal(),
      {
        canDismiss: () => !this._gatewayActionBusy,
        manageAttribute: false,
      },
    );
  }

  protected override updated(changed: Map<PropertyKey, unknown>): void {
    super.updated(changed);
    this._escape.sync(this._pendingNav !== null, (ev) => {
      ev.preventDefault();
      this._cancelDirtyNav();
    });
    this._outsidePointer.sync(
      this._roomMenuOpen,
      () => {
        this._roomMenuOpen = false;
      },
      (path) => {
        const anchor = this.shadowRoot?.querySelector(".ig-ws-room-menu-anchor");
        return Boolean(anchor && path.includes(anchor));
      },
    );
    const confirmDialog =
      this.shadowRoot?.querySelector<HTMLDialogElement>("dialog.ig-confirm-dialog") ?? null;
    this._syncConfirmLightDismiss(confirmDialog);
    if (changed.has("_gatewayConfirmModal")) {
      if (confirmDialog) {
        if (this._gatewayConfirmModal && !confirmDialog.open && confirmDialog.isConnected) {
          confirmDialog.showModal();
          this.shadowRoot?.querySelector<HTMLButtonElement>(".ig-dialog-cancel")?.focus();
        } else if (!this._gatewayConfirmModal && confirmDialog.open) {
          confirmDialog.close();
        }
      }
    }
    this._syncBeforeUnloadGuard();
  }

  protected override _normalizeConfig(raw: Record<string, unknown>): IntegrationSettingsCardConfig {
    return {
      type: cleanConfigString(raw.type),
      entry_id: cleanConfigString(raw.entry_id),
      show_header: cleanOptionalBoolean(raw.show_header),
      layout: _normalizeLayout(raw.layout),
      room_navigation_enabled: cleanOptionalBoolean(raw.room_navigation_enabled),
      show_support_links: cleanOptionalBoolean(raw.show_support_links),
      language: cleanConfigString(raw.language),
    };
  }

  protected override _cardSizeOptions(): object {
    return { layout: this._config.layout ?? "compact" };
  }

  protected override _configResetAction(
    prevConfig: IntegrationSettingsCardConfig,
    nextConfig: IntegrationSettingsCardConfig,
    hadConfig: boolean,
  ): ConfigResetAction {
    if (prevConfig.entry_id !== nextConfig.entry_id) {
      return "clear";
    }
    return super._configResetAction(prevConfig, nextConfig, hadConfig);
  }

  protected override _onConfigChanged(
    prevConfig: IntegrationSettingsCardConfig,
    nextConfig: IntegrationSettingsCardConfig,
  ): void {
    if (prevConfig.entry_id !== nextConfig.entry_id) {
      this._draft = null;
      this._draftBaseline = null;
      this._lastPayload = null;
      this._lastValidPayload = null;
      this._savedOverride = null;
      this._actionError = null;
      this._reloadRecommended = false;
      this._didApplyInitialEmptyNav = false;
      this._pendingNav = null;
      this._embeddedDirtyUnitKey = null;
      this._embeddedDirtySections = new Set();
      this._resetTransientGatewayState(true);
      this._clearReloadHoldover();
      this._hubWidget.resetForConfig(true);
    } else if (prevConfig.language !== nextConfig.language) {
      this._hubWidget.resetForConfig(false);
    }
    this._hubWidget.setHass(nextConfig.layout === "workspace" ? this._widget.hass : null);
    this._syncWorkspaceWindowListener();
  }

  protected override _onHassChanged(
    _prevHass: HomeAssistant | null | undefined,
    nextHass: HomeAssistant | null | undefined,
  ): void {
    this._hubWidget.setHass(this._isWorkspace() ? nextHass : null);
    if (!nextHass) {
      this._resetTransientGatewayState(false);
    }
  }

  private _clearReloadHoldover(): void {
    this._reloadHoldoverUntilMs = 0;
    if (this._reloadHoldoverTimer !== null) {
      clearTimeout(this._reloadHoldoverTimer);
      this._reloadHoldoverTimer = null;
    }
  }

  private _armReloadHoldover(): void {
    this._savedOverride = null;
    this._clearReloadHoldover();
    this._reloadHoldoverUntilMs = Date.now() + _RELOAD_HOLDOVER_MS;
    this._reloadHoldoverTimer = setTimeout(() => {
      this._reloadHoldoverTimer = null;
      this._reloadHoldoverUntilMs = 0;
      this.requestUpdate();
    }, _RELOAD_HOLDOVER_MS);
  }

  private _isInReloadHoldover(): boolean {
    return this._reloadHoldoverUntilMs > 0 && Date.now() < this._reloadHoldoverUntilMs;
  }

  private _resetTransientGatewayState(resetScope: boolean): void {
    this._gatewayActionGen += 1;
    this._gatewayActionBusy = false;
    this._gatewayActionKind = null;
    this._gatewayActionError = null;
    this._gatewayConfirmModal = null;
    const dialog = this.shadowRoot?.querySelector<HTMLDialogElement>("dialog.ig-confirm-dialog");
    if (dialog?.open) {
      dialog.close();
    }
    if (resetScope) {
      this._pairedUnitsExpanded = false;
      this._pairingDialogOpen = false;
      this._pairingWasResumable = false;
      this._pairingUserCollapsedWhileRunning = false;
      this._acknowledgedPairingFailureKey = null;
    }
  }

  private async _ensurePairingDialogLoaded(): Promise<void> {
    if (this._pairingDialogLoaded) return;
    if (!this._pairingDialogLoadPromise) {
      this._pairingDialogLoadPromise = import("../../components/pairing_dialog.ts").catch((err) => {
        this._pairingDialogLoadPromise = null;
        throw err;
      });
    }
    await this._pairingDialogLoadPromise;
    if (this.isConnected) {
      this._pairingDialogLoaded = true;
    }
  }

  private async _openPairingDialog(): Promise<void> {
    try {
      await this._ensurePairingDialogLoaded();
      if (this.isConnected) {
        this._pairingDialogOpen = true;
      }
    } catch (err) {
      if (!this.isConnected) return;
      const errMessage = extractHaErrorMessage(err, undefined, this._lang());
      this._gatewayActionError = errMessage;
      showToast(errMessage, { kind: "error", host: this, lang: this._lang() });
    }
  }

  private _refreshAfterGatewayAction(): void {
    if (!this._widget.isSubscribed) {
      this._widget.invalidateWatchKey();
      void this._widget.refresh();
    }
    if (this._isWorkspace() && !this._hubWidget.isSubscribed) {
      this._hubWidget.invalidateWatchKey();
      void this._hubWidget.refresh();
    }
  }

  protected override _wsParams(): Record<string, unknown> {
    const params: Record<string, unknown> = {
      language: resolveCardLang(this._widget.hass, this._config.language),
    };
    if (this._config.entry_id) params.entry_id = this._config.entry_id;
    return params;
  }

  protected override _onPayload(payload: IntegrationSettingsPayload): void {
    // Ignore stale pushes generated before our most recent confirmed save response.
    if (
      this._savedOverride?.found &&
      payload.found &&
      isOlderServerTimestamp(payload.server_now_utc, this._savedOverride.server_now_utc)
    ) {
      return;
    }
    this._savedOverride = null;

    const inHoldover = this._isInReloadHoldover();
    if (payload.found) {
      this._lastValidPayload = payload;
      this._clearReloadHoldover();
    } else if (inHoldover) {
      return;
    } else {
      this._lastValidPayload = null;
    }

    const prevBaseline = this._draftBaseline ?? this._lastPayload;
    this._lastPayload = payload;
    if (!payload.found) {
      this._resetTransientGatewayState(true);
      this._draft = null;
      this._draftBaseline = null;
      return;
    }

    if (!payload.can_manage) {
      this._resetTransientGatewayState(true);
    } else {
      const resumable = isPairingResumable(payload.pairing);
      if (resumable) {
        this._acknowledgedPairingFailureKey = null;
        if (!this._pairingWasResumable) {
          this._pairingUserCollapsedWhileRunning = false;
        }
        if (!this._isWorkspace() && !this._pairingUserCollapsedWhileRunning) {
          const next = new Set(this._expandedSections);
          next.add("advanced");
          this._expandedSections = next;
        }
        this._pairingWasResumable = true;
        void this._ensurePairingDialogLoaded();
      } else {
        this._pairingWasResumable = false;
        this._pairingUserCollapsedWhileRunning = false;
      }
    }

    // One-shot Day-1 empty-gateway navigation: land on Advanced & gateway once so
    // the "Pair first unit" CTA is immediately visible without overriding later tab switches.
    if (!this._didApplyInitialEmptyNav) {
      this._didApplyInitialEmptyNav = true;
      if (payload.can_manage && payload.rooms.length === 0 && !this._hadSavedNav) {
        this._activeNode = "advanced";
      }
    }

    // 3-way merge incoming backend payload against last baseline so user edits stay
    // intact while untouched fields pick up live backend updates.
    if (this._draft === null || !prevBaseline?.found) {
      this._draft = draftFromPayload(payload);
    } else {
      this._draft = mergeDraftWithPayload(prevBaseline, payload, this._draft);
    }
    this._draftBaseline = payload;
  }

  private _t(
    key: IntegrationSettingsCardI18nKey,
    vars?: Readonly<Record<string, string | number>>,
  ): string {
    return tCard(INTEGRATION_SETTINGS_CARD_I18N, this._lang(), key, vars);
  }

  private _tc(key: CommonUiI18nKey, vars?: Readonly<Record<string, string | number>>): string {
    return tCard(COMMON_UI_I18N, this._lang(), key, vars);
  }

  private _toggleSection(sectionId: IntegrationSettingsSectionId): void {
    const next = new Set(this._expandedSections);
    const willOpen = !next.has(sectionId);
    if (willOpen) {
      next.add(sectionId);
    } else {
      next.delete(sectionId);
    }
    saveDisclosureOpen(_disclosureKey(sectionId), willOpen, this);
    if (sectionId === "advanced") {
      if (isPairingResumable(this._resolvedData()?.pairing)) {
        this._pairingUserCollapsedWhileRunning = !willOpen;
      }
      if (!willOpen) {
        this._gatewayActionError = null;
      }
    }
    this._expandedSections = next;
  }

  private _toggleAllSections(): void {
    const allOpen = INTEGRATION_SETTINGS_SECTIONS.every((id) => this._expandedSections.has(id));
    const next = new Set<IntegrationSettingsSectionId>();
    for (const sectionId of INTEGRATION_SETTINGS_SECTIONS) {
      saveDisclosureOpen(_disclosureKey(sectionId), !allOpen, this);
      if (!allOpen) next.add(sectionId);
    }
    if (isPairingResumable(this._resolvedData()?.pairing)) {
      this._pairingUserCollapsedWhileRunning = allOpen;
    }
    if (allOpen) {
      this._gatewayActionError = null;
    }
    this._expandedSections = next;
  }

  private _dismissGatewayActionError(): void {
    const restoreFocus = this.shadowRoot?.activeElement?.closest(".ig-gw-action-error") !== null;
    this._gatewayActionError = null;
    if (restoreFocus) {
      focusShadowElement(this, [".ig-gw-pair-btn", ".ig-disclosure-btn"]);
    }
  }

  private _dismissConfirmModalError(): void {
    const restoreFocus = this.shadowRoot?.activeElement?.closest(".ig-dialog-error") !== null;
    this._gatewayActionError = null;
    if (restoreFocus) {
      focusShadowElement(this, [
        '.ig-confirm-dialog [data-action="confirm-modal"]',
        ".ig-dialog-cancel",
      ]);
    }
  }

  private _openGatewayConfirmModal(modal: GatewayConfirmModalState): void {
    if (this._gatewayActionBusy) return;
    this._gatewayActionError = null;
    this._gatewayConfirmModal = modal;
  }

  private _closeGatewayConfirmModal(): void {
    if (this._gatewayActionBusy) return;
    const dialog = this.shadowRoot?.querySelector<HTMLDialogElement>("dialog.ig-confirm-dialog");
    if (dialog?.open) {
      dialog.close();
    } else {
      this._gatewayActionError = null;
      this._gatewayConfirmModal = null;
    }
  }

  private _onConfirmDialogCancel(ev: Event): void {
    if (this._gatewayActionBusy) {
      ev.preventDefault();
    }
  }

  private _onConfirmDialogClose(): void {
    const dialog = this.shadowRoot?.querySelector<HTMLDialogElement>("dialog.ig-confirm-dialog");
    if (dialog) {
      dialog.returnValue = "";
    }
    this._gatewayActionError = null;
    this._gatewayConfirmModal = null;
  }

  private async _syncGatewayTime(entryId: string | null): Promise<void> {
    const hass = this._widget.hass;
    if (!hass || this._gatewayActionBusy) return;
    const gen = ++this._gatewayActionGen;
    this._gatewayActionBusy = true;
    this._gatewayActionKind = "sync_tz";
    this._gatewayActionError = null;
    const lang = this._lang();
    const cleanEntryId = entryId?.trim() || null;
    const msg: HassWebSocketMessage = {
      type: WS_COMMANDS.syncGatewayTimeSettings,
      language: lang,
    };
    if (cleanEntryId) msg.entry_id = cleanEntryId;

    try {
      const res = await hass.callWS<{ dst_rule_supported?: boolean | null }>(msg);
      if (gen !== this._gatewayActionGen || !this.isConnected) return;
      const toastMsg =
        res?.dst_rule_supported === false
          ? `${this._t("gateway_mgmt_sync_tz_toast")} · ${this._t("gateway_mgmt_sync_tz_non_eu_note")}`
          : this._t("gateway_mgmt_sync_tz_toast");
      showToast(toastMsg, { kind: "success", host: this, lang });
      this._refreshAfterGatewayAction();
    } catch (err) {
      if (gen !== this._gatewayActionGen || !this.isConnected) return;
      const errMessage = extractHaErrorMessage(err, undefined, this._lang());
      this._gatewayActionError = errMessage;
      showToast(errMessage, { kind: "error", host: this, lang: this._lang() });
    } finally {
      if (gen === this._gatewayActionGen) {
        this._gatewayActionBusy = false;
        this._gatewayActionKind = null;
      }
    }
  }

  private async _confirmGatewayModal(entryId: string | null): Promise<void> {
    const modal = this._gatewayConfirmModal;
    const hass = this._widget.hass;
    if (!modal || !hass || this._gatewayActionBusy) return;
    const gen = ++this._gatewayActionGen;
    this._gatewayActionBusy = true;
    this._gatewayActionKind = modal.kind;
    this._gatewayActionError = null;
    const lang = this._lang();
    const cleanEntryId = entryId?.trim() || null;

    try {
      if (modal.kind === "reboot") {
        const msg: HassWebSocketMessage = {
          type: WS_COMMANDS.rebootGateway,
          language: lang,
        };
        if (cleanEntryId) msg.entry_id = cleanEntryId;
        await hass.callWS(msg);
        if (gen !== this._gatewayActionGen || !this.isConnected) return;
        this._gatewayActionBusy = false;
        this._gatewayActionKind = null;
        this._closeGatewayConfirmModal();
        showToast(this._t("gateway_mgmt_reboot_toast"), { kind: "success", host: this, lang });
      } else {
        const msg: HassWebSocketMessage = {
          type: WS_COMMANDS.unbindUnit,
          slave: modal.unit.slave,
          remove_from_ha: true,
          language: lang,
        };
        if (cleanEntryId) msg.entry_id = cleanEntryId;
        const res = await hass.callWS<{ reloading?: boolean }>(msg);
        if (gen !== this._gatewayActionGen || !this.isConnected) return;
        if (res?.reloading) {
          this._armReloadHoldover();
        }
        this._gatewayActionBusy = false;
        this._gatewayActionKind = null;
        this._closeGatewayConfirmModal();
        showToast(this._t("unit_unbind_toast", { unit: modal.unit.name }), {
          kind: "success",
          host: this,
          lang,
        });
      }
      this._refreshAfterGatewayAction();
    } catch (err) {
      if (gen !== this._gatewayActionGen || !this.isConnected) return;
      this._clearReloadHoldover();
      const errMessage = extractHaErrorMessage(err, undefined, this._lang());
      this._gatewayActionError = errMessage;
      this._gatewayActionBusy = false;
      this._gatewayActionKind = null;
      showToast(errMessage, { kind: "error", host: this, lang: this._lang() });
    } finally {
      if (gen === this._gatewayActionGen) {
        this._gatewayActionBusy = false;
        this._gatewayActionKind = null;
      }
    }
  }

  private _commitWorkspaceNode(node: WorkspaceNodeId, updateHash: boolean): void {
    this._roomMenuOpen = false;
    this._pendingNav = null;
    if (extractRoomKeyFromNode(node) !== extractRoomKeyFromNode(this._activeNode)) {
      this._embeddedDirtyUnitKey = null;
      this._embeddedDirtySections = new Set();
    }
    this._activeNode = node;
    const entryId = this._storageEntryId();
    _writeStorageString(_scopedStorageKey(_WS_NAV_STORAGE_KEY, entryId), node, this);
    _writeStorageString(_WS_NAV_STORAGE_KEY, node, this);
    if (updateHash) {
      this._syncUrlHash(node, this._roomSubpage);
    }
  }

  private _commitRoomSubpage(page: WorkspaceRoomSubpage, updateHash: boolean): void {
    this._roomMenuOpen = false;
    this._pendingNav = null;
    if ((this._roomSubpage === "schedule") !== (page === "schedule")) {
      this._embeddedDirtyUnitKey = null;
      this._embeddedDirtySections = new Set();
    }
    this._roomSubpage = page;
    const entryId = this._storageEntryId();
    _writeStorageString(_scopedStorageKey(_WS_ROOM_TAB_STORAGE_KEY, entryId), page, this);
    _writeStorageString(_WS_ROOM_TAB_STORAGE_KEY, page, this);
    if (updateHash) {
      this._syncUrlHash(this._activeNode, page);
    }
  }

  private _selectWorkspaceNode(node: WorkspaceNodeId): boolean {
    if (this._wouldLoseDraftOnNodeSwitch(node)) {
      this._roomMenuOpen = false;
      this._pendingNav = { kind: "node", node };
      focusShadowElement(this, [".ig-ws-dirty-stay", ".ig-ws-dirty-discard"]);
      return false;
    }
    this._commitWorkspaceNode(node, true);
    return true;
  }

  private _selectRoomSubpage(page: WorkspaceRoomSubpage): boolean {
    if (this._wouldLoseDraftOnSubpageSwitch(page)) {
      this._roomMenuOpen = false;
      this._pendingNav = { kind: "subpage", page };
      focusShadowElement(this, [".ig-ws-dirty-stay", ".ig-ws-dirty-discard"]);
      return false;
    }
    this._commitRoomSubpage(page, true);
    return true;
  }

  private _discardActiveViewDrafts(): void {
    if (this._hasIntegrationDraftChanges()) {
      this._discardChanges();
    }
    if (this._hasEmbeddedUnsavedChanges()) {
      this._embeddedHost()?.discardUnsavedChanges();
      this._embeddedDirtyUnitKey = null;
      this._embeddedDirtySections = new Set();
    }
  }

  private _confirmDiscardNav(): void {
    const pending = this._pendingNav;
    this._pendingNav = null;
    if (!pending) return;
    this._discardActiveViewDrafts();
    if (pending.kind === "node") {
      this._commitWorkspaceNode(pending.node, true);
    } else if (pending.kind === "subpage") {
      this._commitRoomSubpage(pending.page, true);
    } else {
      this._commitWorkspaceNode(pending.node, false);
      if (pending.page !== undefined) {
        this._commitRoomSubpage(pending.page, false);
      }
    }
  }

  private _cancelDirtyNav(): void {
    if (!this._pendingNav) return;
    const wasHash = this._pendingNav.kind === "hash";
    this._pendingNav = null;
    if (wasHash) {
      this._syncUrlHash(this._activeNode, this._roomSubpage);
    }
  }

  private _onEmbeddedDirtyChange(ev: CustomEvent<EmbeddedDirtyChangeDetail>): void {
    const dirty = ev.detail?.dirty === true;
    const activeRoomKey = extractRoomKeyFromNode(this._activeNode);
    const unitKey = ev.detail?.unitKey ?? activeRoomKey;
    if (dirty && unitKey) {
      this._embeddedDirtyUnitKey = unitKey;
      this._embeddedDirtySections = new Set(ev.detail?.dirtySections ?? []);
    } else {
      this._embeddedDirtyUnitKey = null;
      this._embeddedDirtySections = new Set();
    }
    this._syncBeforeUnloadGuard();
  }

  private _onEmbeddedCopyClose(): void {
    focusShadowElement(this, [".ig-ws-room-menu-btn"]);
  }

  private _triggerEmbeddedUnitAction(action: "refresh" | "copy"): void {
    this._embeddedHost()?.triggerUnitAction(action);
  }

  private _toggleDevicesBranch(): void {
    const next = !this._devicesExpanded;
    this._devicesExpanded = next;
    saveDisclosureOpen(_WS_DEVICES_BRANCH_KEY, next, this);
  }

  private _updateDraft(
    updater: (prev: IntegrationSettingsDraft) => IntegrationSettingsDraft,
  ): void {
    const data = this._resolvedData();
    if (!data?.found) return;
    const base = this._draft ?? draftFromPayload(data);
    this._draft = updater(base);
    this._actionError = null;
  }

  private _moveRoom(index: number, delta: -1 | 1): void {
    const data = this._resolvedData();
    if (!data?.found) return;
    const current = this._draft ?? draftFromPayload(data);
    const visibleKeys = orderedDraftRooms(data, current).map((room) => room.key);
    const nextOrder = moveRoomOrderItem(visibleKeys, index, delta);
    this._draft = {
      ...current,
      room_sort_mode: "custom",
      room_order: nextOrder,
    };
    this._actionError = null;
  }

  private _discardChanges(): void {
    const data = this._resolvedData();
    if (!data?.found) return;
    this._draft = draftFromPayload(data);
    this._actionError = null;
  }

  private _isHoldingOver(): boolean {
    return (
      !this._savedOverride?.found &&
      !this._widget.data?.found &&
      this._isInReloadHoldover() &&
      this._lastValidPayload !== null
    );
  }

  private _resolvedData(): IntegrationSettingsPayload | null {
    if (this._savedOverride?.found) return this._savedOverride;
    if (this._widget.data?.found) return this._widget.data;
    if (this._isInReloadHoldover() && this._lastValidPayload?.found) return this._lastValidPayload;
    return this._widget.data;
  }

  private async _onSubmit(ev: Event): Promise<void> {
    ev.preventDefault();
    await this._saveChanges();
  }

  private async _saveChanges(): Promise<void> {
    const data = this._resolvedData();
    const hass = this._widget.hass;
    if (!data?.found || !data.can_manage || !hass || this._saving) return;

    const draft = this._draft ?? draftFromPayload(data);
    const errors = validateIntegrationSettingsDraft(data, draft);
    if (errors.length > 0) {
      if (this._isWorkspace()) {
        this._commitWorkspaceNode(errors[0].section, true);
      } else {
        const nextExpanded = new Set(this._expandedSections);
        for (const err of errors) {
          nextExpanded.add(err.section);
        }
        this._expandedSections = nextExpanded;
      }
      focusShadowElement(this, ['[aria-invalid="true"]']);
      return;
    }

    const patch = buildSettingsPatch(data, draft);
    if (Object.keys(patch).length === 0) {
      showToast(this._t("toast_no_changes"), { host: this, lang: this._lang() });
      return;
    }

    const gen = ++this._saveGen;
    this._saving = true;
    this._actionError = null;
    try {
      const msg: HassWebSocketMessage = {
        type: WS_COMMANDS.setIntegrationSettings,
        settings: patch,
        language: this._lang(),
      };
      if (data.entry_id) msg.entry_id = data.entry_id;
      const response = await hass.callWS<SetIntegrationSettingsResponsePayload>(msg);
      if (!this.isConnected || gen !== this._saveGen) return;
      this._savedOverride = response.settings;
      this._lastPayload = response.settings;
      this._draftBaseline = response.settings;
      this._draft = draftFromPayload(response.settings);
      if (response.dashboard_reload_recommended) {
        this._reloadRecommended = true;
      }
      showToast(this._t("toast_saved"), { host: this, kind: "success", lang: this._lang() });
      void this._widget.refresh();
      if (this._isWorkspace()) {
        void this._hubWidget.refresh();
      }
    } catch (err) {
      if (!this.isConnected || gen !== this._saveGen) return;
      const message = extractHaErrorMessage(err, undefined, this._lang());
      this._actionError = message;
      showToast(message, { host: this, kind: "error", lang: this._lang() });
    } finally {
      if (gen === this._saveGen) {
        this._saving = false;
      }
    }
  }

  private _reloadPage(): void {
    const win = this.ownerDocument?.defaultView ?? (typeof window !== "undefined" ? window : null);
    win?.location?.reload();
  }

  private _renderGatewayDialogs(
    resolvedData: IntegrationSettingsPayload,
    lang: string,
  ): TemplateResult | typeof nothing {
    const gw = resolvedData.gateway;
    if (!resolvedData.can_manage || !gw) return nothing;
    return html`
      ${renderGatewayConfirmModal({
        entryId: resolvedData.entry_id,
        lang,
        modal: this._gatewayConfirmModal,
        actionBusy: this._gatewayActionBusy,
        actionKind: this._gatewayActionKind,
        actionError: this._gatewayActionError,
        t: (key, vars) => this._t(key, vars),
        tc: (key, vars) => this._tc(key, vars),
        onCancelDialog: (ev) => this._onConfirmDialogCancel(ev),
        onCloseDialog: () => this._onConfirmDialogClose(),
        onCloseModal: () => this._closeGatewayConfirmModal(),
        onConfirmModal: (entryId) => void this._confirmGatewayModal(entryId),
        onDismissModalError: () => this._dismissConfirmModalError(),
      })}
      ${
        this._pairingDialogLoaded
          ? html`
              <mv-pairing-dialog
                .hass=${this._widget.hass}
                .entryId=${resolvedData.entry_id}
                .lang=${lang}
                .pairing=${resolvedData.pairing}
                .freeSlaves=${gw.free_slaves}
                .serverClockOffsetMs=${this._widget.clockOffsetMs}
                .open=${this._pairingDialogOpen}
                @mv-pairing-close=${() => {
                  this._pairingDialogOpen = false;
                }}
                @mv-pairing-failure-acknowledged=${(ev: CustomEvent<{ failureKey?: string }>) => {
                  this._acknowledgedPairingFailureKey =
                    ev.detail?.failureKey ?? pairingFailureKey(resolvedData.pairing);
                  this.requestUpdate();
                }}
                @mv-pairing-completed=${(ev: CustomEvent<PairingCompletedEventDetail>) => {
                  this._pairingDialogOpen = false;
                  if (this._lastValidPayload) {
                    this._lastValidPayload = { ...this._lastValidPayload, pairing: null };
                  }
                  if (ev.detail?.reloading !== false) {
                    this._armReloadHoldover();
                  }
                  this._refreshAfterGatewayAction();
                }}
                @mv-pairing-undone=${() => {
                  this._pairingDialogOpen = false;
                  this._refreshAfterGatewayAction();
                }}
                @mv-pairing-refresh=${() => {
                  this._refreshAfterGatewayAction();
                }}
              ></mv-pairing-dialog>
            `
          : nothing
      }
    `;
  }

  protected override render(): TemplateResult {
    const lang = this._lang();
    const { loading, error } = this._widget;
    const holdingOver = this._isHoldingOver();
    const resolvedData = this._resolvedData();

    if (!resolvedData?.found) {
      if (isUnauthorizedSettingsError(error, this._widget.hass)) {
        const showHeader = this._config.show_header !== false;
        const titleKey: IntegrationSettingsCardI18nKey = this._isWorkspace()
          ? "workspace_title"
          : "title";
        return renderAdminRequiredCard({
          showHeader,
          title: tCard(INTEGRATION_SETTINGS_CARD_I18N, lang, titleKey),
          message: tCard(INTEGRATION_SETTINGS_CARD_I18N, lang, "readonly_admin_hint"),
        });
      }
      return renderCardChromeState({
        loading,
        hasData: false,
        error,
        lang,
        skeletonHeights: [28, 52, 52, 52, 52],
        onRetry: () => this._widget.refresh(),
        emptyIcon: "mdi:cog-outline",
        errorFirst: true,
      });
    }

    const draft = this._draft ?? draftFromPayload(resolvedData);
    const { count: dirtyCount, dirtySections } = computeDraftChanges(resolvedData, draft);
    const errors = validateIntegrationSettingsDraft(resolvedData, draft);
    const sensors = listTemperatureSensors(this._widget.hass);
    const showHeader = this._config.show_header !== false;
    const showSupportLinks = this._config.show_support_links !== false;
    const resolvedRooms = orderedDraftRooms(resolvedData, draft);
    const t = (
      key: IntegrationSettingsCardI18nKey,
      vars?: Readonly<Record<string, string | number>>,
    ): string => this._t(key, vars);
    const tc = (key: CommonUiI18nKey, vars?: Readonly<Record<string, string | number>>): string =>
      this._tc(key, vars);
    const pairingBadge = resolveActivePairingBadge(
      resolvedData.pairing,
      this._acknowledgedPairingFailureKey,
      t,
    );
    const unbindDisabled =
      holdingOver ||
      this._gatewayActionBusy ||
      resolvedData.gateway?.connected === false ||
      resolvedData.gateway?.self_test_running === true ||
      isPairingActive(resolvedData.pairing);

    const gatewayMgmt: GatewayManagementRenderContext = {
      uid: this._uid,
      lang,
      payload: resolvedData,
      rooms: resolvedRooms,
      holdingOver,
      pairedUnitsExpanded: this._pairedUnitsExpanded,
      actionBusy: this._gatewayActionBusy,
      actionKind: this._gatewayActionKind,
      actionError: this._gatewayActionError,
      hasConfirmModal: this._gatewayConfirmModal !== null,
      acknowledgedPairingFailureKey: this._acknowledgedPairingFailureKey,
      t,
      tc,
      onTogglePairedUnits: () => {
        this._pairedUnitsExpanded = !this._pairedUnitsExpanded;
      },
      onOpenPairing: () => void this._openPairingDialog(),
      onSyncGatewayTime: (entryId) => void this._syncGatewayTime(entryId),
      onOpenRebootConfirm: () => this._openGatewayConfirmModal({ kind: "reboot" }),
      onOpenUnbindModal: (unit) => this._openGatewayConfirmModal({ kind: "unbind", unit }),
      onDismissActionError: () => this._dismissGatewayActionError(),
    };

    const ctx: IntegrationSettingsSectionContext = {
      uid: this._uid,
      lang,
      payload: resolvedData,
      draft,
      canManage: resolvedData.can_manage,
      saving: this._saving,
      sensors,
      errors,
      gatewayMgmt,
      t,
      tc,
      onUpdateDraft: (updater) => this._updateDraft(updater),
      onMoveRoom: (idx, delta) => this._moveRoom(idx, delta),
    };

    const dialogs = this._renderGatewayDialogs(resolvedData, lang);

    if (this._isWorkspace()) {
      const resolvedNode = resolveWorkspaceNode(this._activeNode, resolvedRooms);
      const currentRoomKey = extractRoomKeyFromNode(resolvedNode);
      const currentRoomName = currentRoomKey
        ? (resolvedRooms.find((r) => r.key === currentRoomKey)?.name ?? null)
        : null;
      const pendingNavGuard: PendingWorkspaceDirtyGuard | null = this._pendingNav
        ? { unitName: this._hasEmbeddedUnsavedChanges() ? currentRoomName : null }
        : null;
      return renderSettingsWorkspace({
        ...ctx,
        host: this,
        hass: this._widget.hass,
        showHeader,
        showSupportLinks,
        entryId: this._config.entry_id ?? resolvedData.entry_id ?? null,
        roomNavigationEnabled: this._config.room_navigation_enabled === true,
        hubPayload: this._hubWidget.data?.found ? this._hubWidget.data : null,
        activeNode: resolvedNode,
        roomSubpage: this._roomSubpage,
        roomMenuOpen: this._roomMenuOpen,
        devicesExpanded: this._devicesExpanded,
        dirtySections,
        dirtyCount,
        embeddedDirtyUnitKey: this._embeddedDirtyUnitKey,
        embeddedDirtySections: this._embeddedDirtySections,
        pendingNavGuard,
        reloadRecommended: this._reloadRecommended,
        holdingOver,
        pairingBadge,
        unbindDisabled,
        widgetError: this._widget.error,
        actionError: this._actionError,
        dialogs,
        onSelectNode: (node) => this._selectWorkspaceNode(node),
        onSelectRoomSubpage: (page) => this._selectRoomSubpage(page),
        onConfirmDiscardNav: () => this._confirmDiscardNav(),
        onCancelDirtyNav: () => this._cancelDirtyNav(),
        onEmbeddedDirtyChange: (ev) => this._onEmbeddedDirtyChange(ev),
        onEmbeddedCopyClose: () => this._onEmbeddedCopyClose(),
        onToggleRoomMenu: () => {
          this._roomMenuOpen = !this._roomMenuOpen;
        },
        onCloseRoomMenu: () => {
          this._roomMenuOpen = false;
        },
        onRefreshUnit: () => this._triggerEmbeddedUnitAction("refresh"),
        onCopyUnit: () => this._triggerEmbeddedUnitAction("copy"),
        onOpenUnbindModal: (unit) => this._openGatewayConfirmModal({ kind: "unbind", unit }),
        onToggleDevicesBranch: () => this._toggleDevicesBranch(),
        onRetryWidget: () => {
          void this._widget.refresh();
          void this._hubWidget.refresh();
        },
        onReloadPage: () => this._reloadPage(),
        onDismissActionError: () => {
          this._actionError = null;
        },
        onDiscard: () => this._discardChanges(),
        onSubmit: (ev) => {
          void this._onSubmit(ev);
        },
      });
    }

    const allExpanded = INTEGRATION_SETTINGS_SECTIONS.every((id) => this._expandedSections.has(id));
    const headerActions = html`
      <div class="ig-header-actions">
        <button
          type="button"
          class="mv-btn-secondary ig-toolbar-btn"
          aria-expanded=${allExpanded ? "true" : "false"}
          @click=${() => this._toggleAllSections()}
        >
          ${allExpanded ? this._t("collapse_all") : this._t("expand_all")}
        </button>
      </div>
    `;

    return html`
      <ha-card>
        <div class="mv-stack">
          ${
            showHeader
              ? renderCardHeader({
                  icon: "mdi:cog-outline",
                  badgeTone: "primary",
                  title: this._t("title"),
                  trailing: headerActions,
                })
              : nothing
          }

          ${renderReloadBanner(holdingOver, t, false)}

          ${renderPostLoadErrorBanner(this._widget.error, this._tc("retry"), () =>
            this._widget.refresh(),
          )}

          ${
            !resolvedData.can_manage
              ? renderAlertRow({
                  severity: "info",
                  icon: "mdi:lock-outline",
                  title: this._t("readonly_admin_hint"),
                })
              : nothing
          }

          ${
            this._reloadRecommended
              ? renderAlertRow({
                  severity: "info",
                  icon: "mdi:refresh",
                  title: this._t("reload_hint"),
                  action: html`
                    <button
                      type="button"
                      class="mv-btn-secondary ig-toolbar-btn"
                      @click=${() => this._reloadPage()}
                    >
                      ${this._t("reload_btn")}
                    </button>
                  `,
                })
              : nothing
          }

          <form novalidate @submit=${(ev: Event) => this._onSubmit(ev)}>
            <div class="ig-flat-list">
              ${INTEGRATION_SETTINGS_SECTIONS.map((sectionId) => {
                const isOpen = this._expandedSections.has(sectionId);
                const isDirty = dirtySections.has(sectionId);
                const hasError = errors.some((err) => err.section === sectionId);
                const bodyId = `${this._uid}-sec-${sectionId}`;
                const showCompactPairingChip =
                  sectionId === "advanced" && resolvedData.can_manage && pairingBadge !== null;
                return html`
                  <div class="ig-flat-section">
                    <button
                      type="button"
                      class="ig-disclosure-btn ${isDirty ? "is-dirty" : ""} ${hasError ? "is-invalid" : ""}"
                      aria-expanded=${isOpen ? "true" : "false"}
                      aria-controls=${isOpen ? bodyId : nothing}
                      @click=${() => this._toggleSection(sectionId)}
                    >
                      <span class="ig-disclosure-lead">
                        <ha-icon
                          class="ig-section-icon"
                          icon=${sectionIcon(sectionId)}
                          aria-hidden="true"
                        ></ha-icon>
                        <span class="ig-disclosure-text">
                          <span class="ig-disclosure-title-row">
                            <span class="ig-disclosure-title">${this._t(sectionTitleKey(sectionId))}</span>
                          </span>
                          <span class="ig-disclosure-sub">
                            ${renderSectionSummary(sectionId, ctx)}
                          </span>
                        </span>
                      </span>
                      <span class="ig-disclosure-trail">
                        ${
                          showCompactPairingChip && pairingBadge
                            ? html`
                                <span
                                  class="mv-chip is-compact${chipToneClass(
                                    pairingBadge.tone === "muted" ? undefined : pairingBadge.tone,
                                  )}"
                                >
                                  ${pairingBadge.label}
                                </span>
                              `
                            : nothing
                        }
                        ${
                          hasError
                            ? html`<ha-icon
                                class="ig-issue-icon"
                                icon="mdi:alert-circle-outline"
                                aria-hidden="true"
                              ></ha-icon>`
                            : isDirty
                              ? html`<span class="ig-dirty-dot" aria-hidden="true"></span>`
                              : nothing
                        }
                        <ha-icon
                          class="ig-chevron ${isOpen ? "is-open" : ""}"
                          icon="mdi:chevron-down"
                          aria-hidden="true"
                        ></ha-icon>
                      </span>
                    </button>
                    ${
                      isOpen
                        ? html`
                            <div class="ig-disclosure-body" id=${bodyId}>
                              ${renderIntegrationSettingsSectionBody(sectionId, ctx)}
                            </div>
                          `
                        : nothing
                    }
                  </div>
                `;
              })}
            </div>

            ${renderLiveRegion({
              role: "alert",
              politeness: "assertive",
              content: renderActionErrorBox({
                message: this._actionError,
                dismissLabel: this._tc("close"),
                onDismiss: () => {
                  this._actionError = null;
                },
              }),
            })}

            ${
              resolvedData.can_manage && (dirtyCount > 0 || this._saving)
                ? html`
                    <div class="ig-save-bar">
                      <span class="ig-save-status">
                        ${
                          dirtyCount === 1
                            ? this._t("unsaved_changes_one")
                            : this._t("unsaved_changes", { count: dirtyCount })
                        }
                      </span>
                      <div class="ig-save-actions">
                        <button
                          type="button"
                          class="mv-btn-secondary"
                          ?disabled=${this._saving}
                          @click=${() => this._discardChanges()}
                        >
                          ${this._t("discard")}
                        </button>
                        <button
                          type="submit"
                          class="mv-btn-primary"
                          ?disabled=${this._saving}
                        >
                          ${
                            this._saving
                              ? this._t("saving")
                              : this._t("save_changes_count", { count: dirtyCount })
                          }
                        </button>
                      </div>
                    </div>
                  `
                : nothing
            }
          </form>

          ${renderSupportFooter(showSupportLinks, t, tc, false)}
        </div>
        ${dialogs}
      </ha-card>
    `;
  }
}
