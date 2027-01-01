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

import { OutsidePointerController } from "../../controllers/outside_pointer.ts";
import { WidgetDataController } from "../../controllers/widget_data.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
import {
  INTEGRATION_SETTINGS_CARD_I18N,
  type IntegrationSettingsCardI18nKey,
} from "../../generated/i18n/integration_settings.ts";
import { loadDisclosureOpen, saveDisclosureOpen } from "../../shared/disclosure_state.ts";
import {
  DEVICE_CONFIG_SELECT_UNIT_EVENT,
  DEVICE_CONFIG_SIBLING_READY_EVENT,
  type DeviceConfigSelectUnitDetail,
  WS_COMMANDS,
} from "../../shared/ws_commands.ts";
import { MV_SWITCH_STYLES } from "../../styles/card_patterns.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_DISCLOSURE_STYLES,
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
  renderActionErrorBox,
  renderAlertRow,
  renderCardChromeState,
  renderCardHeader,
  renderLiveRegion,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta } from "../meta.ts";
import { resolveCardLang, tCard } from "../shared.ts";
import type { MvEmbeddedCardHost } from "./embedded-card-host.ts";
import {
  buildSettingsPatch,
  computeDraftChanges,
  draftFromPayload,
  INTEGRATION_SETTINGS_SECTIONS,
  type IntegrationSettingsCardConfig,
  type IntegrationSettingsDraft,
  type IntegrationSettingsLayout,
  type IntegrationSettingsSectionId,
  listTemperatureSensors,
  moveRoomOrderItem,
  orderedDraftRooms,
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
  parseWorkspaceRoomSubpage,
  renderSettingsWorkspace,
  resolveWorkspaceNode,
  type WorkspaceNodeId,
  type WorkspaceRoomSubpage,
} from "./integration-settings-workspace.ts";

let _instanceCounter = 0;

const _WS_DEVICES_BRANCH_KEY = "settings_workspace:devices_branch";
const _WS_NAV_STORAGE_KEY = "meltem_disclosure_v1:settings_workspace_nav";
const _WS_ROOM_TAB_STORAGE_KEY = "meltem_disclosure_v1:settings_workspace_room_tab";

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
    MV_DISCLOSURE_STYLES,
    MV_MENU_STYLES,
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
  };

  private readonly _uid = `ig${++_instanceCounter}`;
  private readonly _hubWidget: WidgetDataController<DeviceConfigHubPayload>;
  private readonly _outsidePointer: OutsidePointerController;
  private _saveGen = 0;
  private _lastPayload: IntegrationSettingsPayload | null = null;
  private _savedOverride: IntegrationSettingsPayload | null = null;
  private _unitSelectWindow: Window | null = null;

  declare private _draft: IntegrationSettingsDraft | null;
  declare private _expandedSections: ReadonlySet<IntegrationSettingsSectionId>;
  declare private _saving: boolean;
  declare private _actionError: string | null;
  declare private _reloadRecommended: boolean;
  declare private _activeNode: WorkspaceNodeId;
  declare private _roomSubpage: WorkspaceRoomSubpage;
  declare private _roomMenuOpen: boolean;
  declare private _devicesExpanded: boolean;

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
  }

  private _isWorkspace(): boolean {
    return this._config.layout === "workspace";
  }

  private readonly _handleSelectUnitEvent = (ev: Event): void => {
    if (!this._isWorkspace()) return;
    const customEv = ev as CustomEvent<DeviceConfigSelectUnitDetail>;
    const detail = customEv.detail;
    if (!detail?.unitKey) return;
    const expectedEntry = this._config.entry_id ?? this._widget.data?.entry_id ?? null;
    if (expectedEntry && detail.entryId && detail.entryId !== expectedEntry) return;
    detail.handled = true;
    if (!detail.checkOnly) {
      this._selectWorkspaceNode(`room:${detail.unitKey}`);
    }
  };

  private _syncWorkspaceWindowListener(): void {
    const win = this.ownerDocument?.defaultView ?? (typeof window !== "undefined" ? window : null);
    const shouldListen = this.isConnected && this._isWorkspace() && win !== null;
    if (shouldListen && this._unitSelectWindow !== win) {
      this._detachWorkspaceWindowListener();
      win.addEventListener(DEVICE_CONFIG_SELECT_UNIT_EVENT, this._handleSelectUnitEvent);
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
      this._unitSelectWindow = null;
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this._expandedSections = _initialExpandedSections(this);
    const savedBranch = loadDisclosureOpen(_WS_DEVICES_BRANCH_KEY, this);
    this._devicesExpanded = savedBranch !== false;
    const savedTab = _readStorageString(_WS_ROOM_TAB_STORAGE_KEY, this);
    this._roomSubpage = parseWorkspaceRoomSubpage(savedTab);
    const savedNav = _readStorageString(_WS_NAV_STORAGE_KEY, this);
    if (savedNav) {
      this._activeNode = savedNav as WorkspaceNodeId;
    }
    this._syncWorkspaceWindowListener();
  }

  override disconnectedCallback(): void {
    this._roomMenuOpen = false;
    this._outsidePointer.stop();
    this._detachWorkspaceWindowListener();
    super.disconnectedCallback();
  }

  protected override updated(): void {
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
  }

  protected override _normalizeConfig(raw: Record<string, unknown>): IntegrationSettingsCardConfig {
    return {
      type: cleanConfigString(raw.type),
      entry_id: cleanConfigString(raw.entry_id),
      show_header: cleanOptionalBoolean(raw.show_header),
      layout: _normalizeLayout(raw.layout),
      room_navigation_enabled: cleanOptionalBoolean(raw.room_navigation_enabled),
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
      this._lastPayload = null;
      this._savedOverride = null;
      this._actionError = null;
      this._reloadRecommended = false;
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
      payload.server_now_utc < this._savedOverride.server_now_utc
    ) {
      return;
    }
    this._savedOverride = null;
    const prevData = this._lastPayload;
    this._lastPayload = payload;
    if (!payload.found) {
      this._draft = null;
      return;
    }
    // Keep active user edits intact across background pushes; initialize or refresh when clean.
    if (this._draft === null || !prevData?.found) {
      this._draft = draftFromPayload(payload);
      return;
    }
    const { count } = computeDraftChanges(prevData, this._draft);
    if (count === 0) {
      this._draft = draftFromPayload(payload);
    }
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
    this._expandedSections = next;
  }

  private _toggleAllSections(): void {
    const allOpen = INTEGRATION_SETTINGS_SECTIONS.every((id) => this._expandedSections.has(id));
    const next = new Set<IntegrationSettingsSectionId>();
    for (const sectionId of INTEGRATION_SETTINGS_SECTIONS) {
      saveDisclosureOpen(_disclosureKey(sectionId), !allOpen, this);
      if (!allOpen) next.add(sectionId);
    }
    this._expandedSections = next;
  }

  private _selectWorkspaceNode(node: WorkspaceNodeId): void {
    this._roomMenuOpen = false;
    this._activeNode = node;
    _writeStorageString(_WS_NAV_STORAGE_KEY, node, this);
  }

  private _selectRoomSubpage(page: WorkspaceRoomSubpage): void {
    this._roomMenuOpen = false;
    this._roomSubpage = page;
    _writeStorageString(_WS_ROOM_TAB_STORAGE_KEY, page, this);
  }

  private _triggerEmbeddedUnitAction(action: "refresh" | "copy"): void {
    const embedHost = this.shadowRoot?.querySelector<MvEmbeddedCardHost>("mv-embedded-card-host");
    const mounted = embedHost?.mountedElement;
    if (!mounted) return;
    // In production the bundle mounts a lazy wrapper shell whose real card
    // implementation lives as its first Light-DOM child (`*-impl`).
    const methodName = action === "refresh" ? "triggerRefresh" : "toggleCopyPanel";
    const direct = mounted as HTMLElement & {
      triggerRefresh?: () => void;
      toggleCopyPanel?: () => void;
    };
    const child = mounted.firstElementChild as
      | (HTMLElement & { triggerRefresh?: () => void; toggleCopyPanel?: () => void })
      | null;
    const target = typeof direct[methodName] === "function" ? direct : child;
    target?.[methodName]?.();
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

  private _resolvedData(): IntegrationSettingsPayload | null {
    if (this._savedOverride?.found) return this._savedOverride;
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
        this._selectWorkspaceNode(errors[0].section);
      } else {
        const nextExpanded = new Set(this._expandedSections);
        for (const err of errors) {
          nextExpanded.add(err.section);
        }
        this._expandedSections = nextExpanded;
      }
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

  protected override render(): TemplateResult {
    const lang = this._lang();
    const { loading, error } = this._widget;
    const resolvedData = this._resolvedData();

    if (!resolvedData?.found) {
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

    const ctx: IntegrationSettingsSectionContext = {
      uid: this._uid,
      lang,
      payload: resolvedData,
      draft,
      canManage: resolvedData.can_manage,
      saving: this._saving,
      sensors,
      errors,
      t: (key, vars) => this._t(key, vars),
      tc: (key, vars) => this._tc(key, vars),
      onUpdateDraft: (updater) => this._updateDraft(updater),
      onMoveRoom: (idx, delta) => this._moveRoom(idx, delta),
    };

    if (this._isWorkspace()) {
      const resolvedRooms = orderedDraftRooms(resolvedData, draft);
      return renderSettingsWorkspace({
        ...ctx,
        host: this,
        hass: this._widget.hass,
        showHeader,
        entryId: this._config.entry_id ?? resolvedData.entry_id ?? null,
        roomNavigationEnabled: this._config.room_navigation_enabled === true,
        hubPayload: this._hubWidget.data?.found ? this._hubWidget.data : null,
        activeNode: resolveWorkspaceNode(this._activeNode, resolvedRooms),
        roomSubpage: this._roomSubpage,
        roomMenuOpen: this._roomMenuOpen,
        devicesExpanded: this._devicesExpanded,
        dirtySections,
        dirtyCount,
        reloadRecommended: this._reloadRecommended,
        widgetError: this._widget.error,
        actionError: this._actionError,
        onSelectNode: (node) => this._selectWorkspaceNode(node),
        onSelectRoomSubpage: (page) => this._selectRoomSubpage(page),
        onToggleRoomMenu: () => {
          this._roomMenuOpen = !this._roomMenuOpen;
        },
        onCloseRoomMenu: () => {
          this._roomMenuOpen = false;
        },
        onRefreshUnit: () => this._triggerEmbeddedUnitAction("refresh"),
        onCopyUnit: () => this._triggerEmbeddedUnitAction("copy"),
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
                return html`
                  <div class="ig-flat-section">
                    <button
                      type="button"
                      class="ig-disclosure-btn ${isDirty ? "is-dirty" : ""} ${hasError ? "is-invalid" : ""}"
                      aria-expanded=${isOpen ? "true" : "false"}
                      aria-controls=${bodyId}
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
        </div>
      </ha-card>
    `;
  }
}
