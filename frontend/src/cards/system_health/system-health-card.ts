/**
 * `custom:meltem-system-health-card` — Gateway Modbus link telemetry,
 * expandable unit communication health, opt-in cumulative counters, admin
 * quick links, and optional project support links for Meltem Modbus.
 */

import { html, nothing, type TemplateResult } from "lit";

import type { PairingCompletedEventDetail } from "../../components/pairing_dialog.ts";
import { ConfirmActionController } from "../../controllers/confirm_action.ts";
import { IntervalController } from "../../controllers/interval.ts";
import { OutsidePointerController } from "../../controllers/outside_pointer.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
import {
  SYSTEM_HEALTH_CARD_I18N,
  type SystemHealthCardI18nKey,
} from "../../generated/i18n/system_health.ts";
import type {
  SystemHealthCumulativeCountersPayload,
  SystemHealthGatewayPayload,
  SystemHealthPayload,
} from "../../generated/ws_types.ts";
import { loadDisclosureOpen, saveDisclosureOpen } from "../../shared/disclosure_state.ts";
import { cleanEntityId, formatDashSep, formatInteger, ownGet } from "../../shared/format.ts";
import { WS_COMMANDS } from "../../shared/ws_commands.ts";
import { MV_DIALOG_STYLES } from "../../styles/card_patterns.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_CONFIRM_BAR_STYLES,
  MV_DISCLOSURE_STYLES,
  MV_EXTERNAL_LINK_STYLES,
  MV_KPI_TILE_STYLES,
  MV_SELECT_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import { showToast } from "../../toast.ts";
import type { HomeAssistant } from "../../types.ts";
import { cleanConfigString, cleanOptionalBoolean, MeltemWidgetCard } from "../base_card.ts";
import {
  renderAlertRow,
  renderCardChromeState,
  renderCardHeader,
  renderDismissibleErrorBox,
  renderEntityChip,
  renderExternalLink,
  renderLiveRegion,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta } from "../meta.ts";
import { PopoutPositionController } from "../popout_position.ts";
import {
  buildEntityWatchKey,
  type ChipTone,
  callHaService,
  canNavigateRoom,
  focusShadowElement,
  handleSpaLinkClick,
  resolveRoomHref,
  tCard,
} from "../shared.ts";
import {
  cleanText,
  type GatewayActionKind,
  type GatewayConfirmModalState,
  isNonNegativeFinite,
  type LabelSpec,
  renderGatewayConfirmModal,
  renderGatewayManagementSection,
  renderGatewaySection,
  renderKpiTile,
  renderNavLink,
  type SystemHealthTextHelper,
  safeInternalUrl,
} from "./system-health-gateway.ts";
import {
  classifyReadGroup,
  formatShortDate,
  isPairingResumable,
  normalizeSafeGitHubIssueUrl,
  type OverallHealthKind,
  overallSystemHealth,
  pairingFailureKey,
  partitionReadGroups,
  systemHealthBadgeTone,
  unitHealthStatus,
  unitNeedsAttention,
} from "./system-health-logic.ts";
import { renderSelfTestSection, SELFTEST_TARGET_ALL } from "./system-health-selftest.ts";
import { SYSTEM_HEALTH_CARD_STYLES } from "./system-health-styles.ts";
import {
  COLLAPSED_READ_GROUP_LIMIT,
  countStaleReadGroups,
  renderEmptyUnitsBlock,
  renderUnitsSection,
} from "./system-health-units.ts";

export interface SystemHealthCardConfig {
  type?: string;
  show_header?: boolean;
  default_expand_diagnostics?: boolean;
  room_navigation_enabled?: boolean;
  device_config_path?: string;
  show_support_links?: boolean;
  language?: string;
}

const _CLOCK_TICK_MS = 10_000;
const _CUMULATIVE_DISCLOSURE_ID = "system_health:cumulative";
const _GATEWAY_MGMT_DISCLOSURE_ID = "system_health:gateway_mgmt";
const _SELFTEST_DISCLOSURE_ID = "system_health:selftest";
const _RELOAD_HOLDOVER_MS = 10_000;
const _SUPPORT_SPONSORS_URL = "https://github.com/sponsors/manndreas";
const _SUPPORT_KOFI_URL = "https://ko-fi.com/manndreas";

const _OVERALL_PILL_SPEC: Readonly<
  Record<OverallHealthKind, LabelSpec & { readonly tone: ChipTone; readonly icon: string }>
> = {
  offline: { tone: "error", icon: "mdi:lan-disconnect", commonKey: "gateway_offline" },
  attention: { tone: "warn", icon: "mdi:alert-outline", cardKey: "status_attention" },
  initializing: { tone: "info", icon: "mdi:progress-clock", cardKey: "overall_initializing" },
  waiting: { tone: "info", icon: "mdi:clock-outline", cardKey: "status_waiting" },
  healthy: { tone: "ok", icon: "mdi:check-circle-outline", cardKey: "status_healthy" },
};

const _CUMULATIVE_TILE_SPECS: ReadonlyArray<{
  readonly field: keyof Pick<
    SystemHealthCumulativeCountersPayload,
    | "modbus_attempts_total"
    | "modbus_failures_total"
    | "link_recycles_total"
    | "failed_read_groups_total"
    | "write_issues_total"
  >;
  readonly entityKey: string;
  readonly labelKey: SystemHealthCardI18nKey;
}> = [
  {
    field: "modbus_attempts_total",
    entityKey: "gateway_modbus_attempts_total",
    labelKey: "cumulative_attempts",
  },
  {
    field: "modbus_failures_total",
    entityKey: "gateway_modbus_failures_total",
    labelKey: "cumulative_failures",
  },
  {
    field: "link_recycles_total",
    entityKey: "gateway_link_recycles_total",
    labelKey: "cumulative_recycles",
  },
  {
    field: "failed_read_groups_total",
    entityKey: "gateway_failed_read_groups_total",
    labelKey: "cumulative_read_failures",
  },
  {
    field: "write_issues_total",
    entityKey: "gateway_write_issues_total",
    labelKey: "cumulative_write_issues",
  },
];

function _hasTimestamp(iso: string | null | undefined): boolean {
  return typeof iso === "string" && Number.isFinite(Date.parse(iso));
}

function _pruneKeySet(
  current: ReadonlySet<string>,
  validKeys: ReadonlySet<string>,
): ReadonlySet<string> {
  if (current.size === 0) return current;
  let changed = false;
  for (const key of current) {
    if (!validKeys.has(key)) {
      changed = true;
      break;
    }
  }
  if (!changed) return current;
  const next = new Set<string>();
  for (const key of current) {
    if (validKeys.has(key)) next.add(key);
  }
  return next;
}

function _hasEnabledCumulativeCounters(cum: SystemHealthCumulativeCountersPayload): boolean {
  return _CUMULATIVE_TILE_SPECS.some((spec) => isNonNegativeFinite(cum[spec.field]));
}

export class MeltemSystemHealthCard extends MeltemWidgetCard<
  SystemHealthCardConfig,
  SystemHealthPayload
> {
  protected static override _meta = cardMeta("meltem-system-health-card");

  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_CHIP_STYLES,
    MV_CONFIRM_BAR_STYLES,
    MV_DISCLOSURE_STYLES,
    MV_EXTERNAL_LINK_STYLES,
    MV_KPI_TILE_STYLES,
    MV_SELECT_STYLES,
    MV_DIALOG_STYLES,
    SYSTEM_HEALTH_CARD_STYLES,
  ];

  static override properties = {
    _expandedUnits: { state: true },
    _expandedReadGroups: { state: true },
    _expandedErrorDetails: { state: true },
    _cumulativeExpanded: { state: true },
    _resetting: { state: true },
    _resetError: { state: true },
    _selfTestExpanded: { state: true },
    _selfTestTarget: { state: true },
    _selfTestSubmitting: { state: true },
    _selfTestError: { state: true },
    _gatewayMgmtExpanded: { state: true },
    _gatewayActionBusy: { state: true },
    _gatewayActionKind: { state: true },
    _gatewayActionError: { state: true },
    _gatewayConfirmModal: { state: true },
    _pairingDialogLoaded: { state: true },
    _pairingDialogOpen: { state: true },
    _nowMs: { state: true },
  };

  declare private _expandedUnits: ReadonlySet<string>;
  declare private _expandedReadGroups: ReadonlySet<string>;
  declare private _expandedErrorDetails: ReadonlySet<string>;
  declare private _cumulativeExpanded: boolean;
  declare private _resetting: boolean;
  declare private _resetError: string | null;
  declare private _selfTestExpanded: boolean;
  declare private _selfTestTarget: string;
  declare private _selfTestSubmitting: boolean;
  declare private _selfTestError: string | null;
  declare private _gatewayMgmtExpanded: boolean;
  declare private _gatewayActionBusy: boolean;
  declare private _gatewayActionKind: GatewayActionKind | null;
  declare private _gatewayActionError: string | null;
  declare private _gatewayConfirmModal: GatewayConfirmModalState | null;
  declare private _pairingDialogLoaded: boolean;
  declare private _pairingDialogOpen: boolean;
  declare private _nowMs: number;

  private readonly _clock: IntervalController;
  private readonly _resetConfirm: ConfirmActionController<"reset_counters">;
  private readonly _outsidePointer: OutsidePointerController;
  private readonly _popoutPosition: PopoutPositionController;
  private readonly _toggledUnits = new Set<string>();
  private _cumulativeUserToggled = false;
  private _lastDefaultExpandDiag: boolean | undefined;
  private _lastEntryId: string | null = null;
  private _resetGen = 0;
  private _selfTestGen = 0;
  private _gatewayActionGen = 0;
  private _selfTestWasRunning = false;
  private _selfTestUserCollapsedWhileRunning = false;
  private _pairingWasResumable = false;
  private _pairingUserCollapsedWhileRunning = false;
  private _acknowledgedPairingFailureKey: string | null = null;
  private _pairingDialogLoadPromise: Promise<unknown> | null = null;
  private _lastValidPayload: SystemHealthPayload | null = null;
  private _reloadHoldoverUntilMs = 0;
  private _reloadHoldoverTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly _refreshClock = (): void => {
    if (this._hasVisibleRelativeTimestamps()) {
      this._nowMs = Date.now();
    }
  };

  constructor() {
    super({
      subscribeType: WS_COMMANDS.subscribeSystemHealth,
      fallbackType: WS_COMMANDS.systemHealth,
      initialConfig: {},
    });
    this._expandedUnits = new Set();
    this._expandedReadGroups = new Set();
    this._expandedErrorDetails = new Set();
    this._cumulativeExpanded = false;
    this._resetting = false;
    this._resetError = null;
    this._selfTestExpanded = false;
    this._selfTestTarget = SELFTEST_TARGET_ALL;
    this._selfTestSubmitting = false;
    this._selfTestError = null;
    this._gatewayMgmtExpanded = false;
    this._gatewayActionBusy = false;
    this._gatewayActionKind = null;
    this._gatewayActionError = null;
    this._gatewayConfirmModal = null;
    this._pairingDialogLoaded = false;
    this._pairingDialogOpen = false;
    this._nowMs = Date.now();
    this._clock = new IntervalController(this);
    this._resetConfirm = new ConfirmActionController(this, {
      isBusy: () => this._resetting,
      onCancel: () => {
        this._resetError = null;
      },
    });
    this._outsidePointer = new OutsidePointerController(this);
    this._popoutPosition = new PopoutPositionController(this);
  }

  public override connectedCallback(): void {
    super.connectedCallback();
    const savedCumulative = loadDisclosureOpen(_CUMULATIVE_DISCLOSURE_ID, this);
    if (savedCumulative !== null) {
      this._cumulativeUserToggled = true;
      this._cumulativeExpanded = savedCumulative;
    }
    const savedGatewayMgmt = loadDisclosureOpen(_GATEWAY_MGMT_DISCLOSURE_ID, this);
    if (savedGatewayMgmt !== null) {
      this._gatewayMgmtExpanded = savedGatewayMgmt;
    }
    const savedSelfTest = loadDisclosureOpen(_SELFTEST_DISCLOSURE_ID, this);
    if (savedSelfTest !== null) {
      this._selfTestExpanded = savedSelfTest;
    }
    this._clock.ensure(this._refreshClock, _CLOCK_TICK_MS, {
      pauseWhenHidden: true,
      onVisible: this._refreshClock,
    });
    this._refreshClock();
  }

  public override disconnectedCallback(): void {
    this._outsidePointer.stop();
    this._popoutPosition.stop();
    super.disconnectedCallback();
    this._resetTransientResetState();
    this._resetTransientSelfTestState(false);
    this._resetTransientGatewayState(false);
    this._clearReloadHoldover();
    this._clock.stop();
  }

  protected override updated(changed: Map<PropertyKey, unknown>): void {
    super.updated(changed);
    this._outsidePointer.sync(
      this._resetConfirm.isOpen && !this._resetting,
      () => this._resetConfirm.close(false),
      (path) => {
        const anchor = this.shadowRoot?.querySelector('.sh-confirm-anchor[data-menu="reset"]');
        return Boolean(anchor && path.includes(anchor));
      },
    );
    this._popoutPosition.sync(this._resetConfirm.isOpen, () => [
      {
        panel: this.shadowRoot?.querySelector<HTMLElement>(".sh-reset-confirm-popout"),
        preferredPlacement: "above",
      },
    ]);
    if (changed.has("_gatewayConfirmModal")) {
      const dialog = this.shadowRoot?.querySelector<HTMLDialogElement>("dialog.sh-confirm-dialog");
      if (dialog) {
        if (this._gatewayConfirmModal && !dialog.open && dialog.isConnected) {
          dialog.showModal();
          this.shadowRoot?.querySelector<HTMLButtonElement>(".sh-dialog-cancel")?.focus();
        } else if (!this._gatewayConfirmModal && dialog.open) {
          dialog.close();
        }
      }
    }
  }

  protected override _normalizeConfig(raw: Record<string, unknown>): SystemHealthCardConfig {
    const rawDeviceConfigPath = cleanConfigString(raw.device_config_path);
    return {
      type: cleanConfigString(raw.type),
      show_header: cleanOptionalBoolean(raw.show_header),
      default_expand_diagnostics: cleanOptionalBoolean(raw.default_expand_diagnostics),
      room_navigation_enabled: cleanOptionalBoolean(raw.room_navigation_enabled),
      device_config_path: canNavigateRoom(rawDeviceConfigPath, true)
        ? rawDeviceConfigPath
        : undefined,
      show_support_links: cleanOptionalBoolean(raw.show_support_links),
      language: cleanConfigString(raw.language),
    };
  }

  protected override _onConfigChanged(
    _prevConfig: SystemHealthCardConfig,
    nextConfig: SystemHealthCardConfig,
  ): void {
    const nextDefault = nextConfig.default_expand_diagnostics === true;
    if (!this._cumulativeUserToggled || nextDefault !== this._lastDefaultExpandDiag) {
      this._cumulativeExpanded = nextDefault;
      this._lastDefaultExpandDiag = nextDefault;
      if (!this._cumulativeExpanded) {
        this._resetConfirm.close(false);
        this._resetError = null;
      }
    }
  }

  protected override _onHassChanged(
    _prevHass: HomeAssistant | null | undefined,
    nextHass: HomeAssistant | null | undefined,
  ): void {
    if (!nextHass) {
      this._resetTransientResetState();
      this._resetTransientSelfTestState(false);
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
    const dialog = this.shadowRoot?.querySelector<HTMLDialogElement>("dialog.sh-confirm-dialog");
    if (dialog?.open) {
      dialog.close();
    }
    if (resetScope) {
      this._gatewayMgmtExpanded = false;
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

  private _resetTransientResetState(): void {
    this._resetGen += 1;
    this._resetting = false;
    this._resetConfirm.close(false);
    this._resetError = null;
  }

  private _resetTransientSelfTestState(resetScope: boolean): void {
    this._selfTestGen += 1;
    this._selfTestSubmitting = false;
    this._selfTestError = null;
    if (resetScope) {
      this._selfTestExpanded = false;
      this._selfTestTarget = SELFTEST_TARGET_ALL;
      this._selfTestWasRunning = false;
      this._selfTestUserCollapsedWhileRunning = false;
    }
  }

  private _shouldRestoreConfirmFocus(): boolean {
    const active = this.shadowRoot?.activeElement ?? null;
    if (active !== null) {
      return active.closest("#sh-reset-confirm-bar") !== null;
    }
    const docActive = this.ownerDocument?.activeElement ?? null;
    return docActive === null || docActive === this.ownerDocument?.body || docActive === this;
  }

  protected override _onPayload(payload: SystemHealthPayload): void {
    this._nowMs = Date.now();
    const nextEntryId = payload.found ? cleanText(payload.entry_id) : null;
    const entryChanged =
      this._lastEntryId !== null && nextEntryId !== null && nextEntryId !== this._lastEntryId;
    if (nextEntryId !== null) {
      this._lastEntryId = nextEntryId;
    }

    const inHoldover = this._isInReloadHoldover();
    if (payload.found && payload.gateway) {
      this._lastValidPayload = payload;
      this._clearReloadHoldover();
    } else if (!inHoldover) {
      this._lastValidPayload = null;
    }

    if (entryChanged || (!payload.found && !inHoldover) || (!payload.gateway && !inHoldover)) {
      this._resetTransientResetState();
      this._resetTransientSelfTestState(true);
      this._resetTransientGatewayState(true);
      this._toggledUnits.clear();
      if (this._expandedUnits.size > 0) this._expandedUnits = new Set();
      if (this._expandedReadGroups.size > 0) this._expandedReadGroups = new Set();
      if (this._expandedErrorDetails.size > 0) this._expandedErrorDetails = new Set();
    }
    if (payload.found && payload.gateway) {
      const validKeys = new Set(payload.units.map((u) => u.key));
      if (!payload.can_manage_gateway) {
        this._resetTransientGatewayState(true);
      } else {
        const resumable = isPairingResumable(payload.pairing);
        if (resumable) {
          this._acknowledgedPairingFailureKey = null;
          if (!this._pairingWasResumable) {
            this._pairingUserCollapsedWhileRunning = false;
          }
          if (!this._pairingUserCollapsedWhileRunning) {
            this._gatewayMgmtExpanded = true;
          }
          this._pairingWasResumable = true;
          void this._ensurePairingDialogLoaded();
        } else {
          this._pairingWasResumable = false;
          this._pairingUserCollapsedWhileRunning = false;
        }
      }
      if (this._selfTestTarget !== SELFTEST_TARGET_ALL && !validKeys.has(this._selfTestTarget)) {
        this._selfTestTarget = SELFTEST_TARGET_ALL;
      }
      const st = payload.self_test;
      if (!st) {
        this._selfTestExpanded = false;
        this._selfTestError = null;
        this._selfTestWasRunning = false;
        this._selfTestUserCollapsedWhileRunning = false;
      } else if (st.status === "running") {
        if (!this._selfTestWasRunning) {
          this._selfTestUserCollapsedWhileRunning = false;
        }
        if (!this._selfTestUserCollapsedWhileRunning) {
          this._selfTestExpanded = true;
        }
        this._selfTestWasRunning = true;
      } else {
        this._selfTestWasRunning = false;
        this._selfTestUserCollapsedWhileRunning = false;
      }
      if (this._toggledUnits.size > 0) {
        for (const key of Array.from(this._toggledUnits)) {
          if (!validKeys.has(key)) this._toggledUnits.delete(key);
        }
      }
      const prunedGroups = _pruneKeySet(this._expandedReadGroups, validKeys);
      if (prunedGroups !== this._expandedReadGroups) this._expandedReadGroups = prunedGroups;
      const validErrorDetailIds = new Set<string>(["gateway"]);
      for (const key of validKeys) validErrorDetailIds.add(`unit:${key}`);
      const prunedErrors = _pruneKeySet(this._expandedErrorDetails, validErrorDetailIds);
      if (prunedErrors !== this._expandedErrorDetails) this._expandedErrorDetails = prunedErrors;
      const prunedUnits = _pruneKeySet(this._expandedUnits, validKeys);
      let nextExpanded: Set<string> | null =
        prunedUnits !== this._expandedUnits ? new Set(prunedUnits) : null;
      const gwOffline = payload.gateway.connected === false;
      for (const unit of payload.units) {
        if (
          unitNeedsAttention(unit, gwOffline) &&
          !this._toggledUnits.has(unit.key) &&
          !prunedUnits.has(unit.key)
        ) {
          nextExpanded ??= new Set(prunedUnits);
          nextExpanded.add(unit.key);
        }
      }
      if (nextExpanded !== null) {
        this._expandedUnits = nextExpanded;
      }
    }

    const canReset = Boolean(
      payload.found &&
        payload.gateway &&
        payload.cumulative.any_enabled &&
        _hasEnabledCumulativeCounters(payload.cumulative) &&
        cleanEntityId(payload.cumulative.reset_button_entity_id),
    );
    if (!canReset) {
      if (this._resetError !== null) {
        this._resetError = null;
      }
      if (this._resetConfirm.isOpen) {
        const restoreFocus = this._shouldRestoreConfirmFocus();
        this._resetConfirm.close(restoreFocus);
      }
    }
  }

  private _hasVisibleRelativeTimestamps(): boolean {
    const data = this._widget.data;
    if (!data?.found || !data.gateway) return false;
    if (_hasTimestamp(data.gateway.last_answer_iso)) return true;
    if (this._expandedUnits.size === 0) return false;
    const gwOffline = data.gateway.connected === false;
    for (const unit of data.units) {
      if (!this._expandedUnits.has(unit.key)) continue;
      if (_hasTimestamp(unit.last_successful_update)) return true;
      if (unit.read_groups.length === 0) continue;
      const { issueGroups } = partitionReadGroups(unit.read_groups);
      const staleCount = countStaleReadGroups(issueGroups);
      const allStale = staleCount === unit.read_groups.length;
      const unitStatus = unitHealthStatus(unit, gwOffline);
      const collapseAll =
        gwOffline || unitStatus === "offline" || unitStatus === "initializing" || allStale;
      if (collapseAll && !this._expandedReadGroups.has(unit.key)) continue;
      const showAll =
        collapseAll ||
        unit.read_groups.length <= COLLAPSED_READ_GROUP_LIMIT ||
        this._expandedReadGroups.has(unit.key);
      if (
        unit.read_groups.some(
          (grp) =>
            _hasTimestamp(grp.last_successful_read) &&
            (showAll || classifyReadGroup(grp).state !== "fresh"),
        )
      ) {
        return true;
      }
    }
    return false;
  }

  protected override _watchKey(): string {
    const data = this._widget.data;
    if (!data?.found) return "";
    const ids: Array<string | null | undefined> = [
      ...Object.values(data.gateway?.entities ?? {}),
      ...Object.values(data.cumulative.entities),
      data.cumulative.reset_button_entity_id,
    ];
    for (const unit of data.units) {
      ids.push(...Object.values(unit.entities));
    }
    return buildEntityWatchKey(this._widget.hass?.states, ids);
  }

  private _t(key: SystemHealthCardI18nKey, vars?: Record<string, string | number>): string {
    return tCard(SYSTEM_HEALTH_CARD_I18N, this._lang(), key, vars);
  }

  private _common(key: CommonUiI18nKey, vars?: Record<string, string | number>): string {
    return tCard(COMMON_UI_I18N, this._lang(), key, vars);
  }

  private _resolveLabel(spec: LabelSpec): string {
    return spec.commonKey !== undefined ? this._common(spec.commonKey) : this._t(spec.cardKey);
  }

  private _scopedUnitLabel(label: string, unitName: string, lang: string): string | undefined {
    const cleanUnit = cleanText(unitName);
    return cleanUnit ? `${label}${formatDashSep(lang)}${cleanUnit}` : undefined;
  }

  private _textHelper(lang: string): SystemHealthTextHelper {
    return {
      lang,
      t: (key, vars) => this._t(key, vars),
      common: (key, vars) => this._common(key, vars),
      resolveLabel: (spec) => this._resolveLabel(spec),
      scopedUnitLabel: (label, unitName) => this._scopedUnitLabel(label, unitName, lang),
    };
  }

  private _serverNow(): number {
    return this._widget.serverNowMs(this._nowMs);
  }

  private _toggleUnit(key: string): void {
    this._toggledUnits.add(key);
    const next = new Set(this._expandedUnits);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
      this._nowMs = Date.now();
    }
    this._expandedUnits = next;
  }

  private _toggleReadGroups(key: string): void {
    const next = new Set(this._expandedReadGroups);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
      this._nowMs = Date.now();
    }
    this._expandedReadGroups = next;
  }

  private _toggleErrorDetail(id: string): void {
    const next = new Set(this._expandedErrorDetails);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    this._expandedErrorDetails = next;
  }

  private _openResetConfirm(): void {
    if (this._resetting) return;
    this._resetError = null;
    this._resetConfirm.open("reset_counters", {
      open: ".sh-confirm-cancel",
      returnPrimary: ".sh-reset-trigger",
      returnFallback: ".sh-cumulative-toggle",
    });
  }

  private _cancelResetConfirm(): void {
    if (this._resetting || !this._resetConfirm.isOpen) return;
    const restoreFocus = this._shouldRestoreConfirmFocus();
    this._resetError = null;
    this._resetConfirm.close(restoreFocus);
  }

  private _dismissResetError(): void {
    const restoreFocus = this.shadowRoot?.activeElement?.closest(".sh-reset-error") !== null;
    this._resetError = null;
    if (restoreFocus) {
      focusShadowElement(this, [
        ".sh-confirm-submit",
        ".sh-confirm-cancel",
        ".sh-reset-trigger",
        ".sh-cumulative-toggle",
      ]);
    }
  }

  private _toggleGatewayMgmt(): void {
    const next = !this._gatewayMgmtExpanded;
    this._gatewayMgmtExpanded = next;
    saveDisclosureOpen(_GATEWAY_MGMT_DISCLOSURE_ID, next, this);
    if (isPairingResumable(this._widget.data?.pairing)) {
      this._pairingUserCollapsedWhileRunning = !next;
    }
    if (!next) {
      this._gatewayActionError = null;
    }
  }

  private _dismissGatewayActionError(): void {
    const restoreFocus = this.shadowRoot?.activeElement?.closest(".sh-gw-mgmt-error") !== null;
    this._gatewayActionError = null;
    if (restoreFocus) {
      focusShadowElement(this, [".sh-gw-mgmt-pair", ".sh-gw-mgmt-toggle"]);
    }
  }

  private _dismissConfirmModalError(): void {
    const restoreFocus = this.shadowRoot?.activeElement?.closest(".sh-dialog-error") !== null;
    this._gatewayActionError = null;
    if (restoreFocus) {
      focusShadowElement(this, [
        '.sh-confirm-dialog [data-action="confirm-modal"]',
        ".sh-dialog-cancel",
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
    const dialog = this.shadowRoot?.querySelector<HTMLDialogElement>("dialog.sh-confirm-dialog");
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
    const dialog = this.shadowRoot?.querySelector<HTMLDialogElement>("dialog.sh-confirm-dialog");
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
    const cleanEntryId = cleanText(entryId);
    const msg: { type: string; entry_id?: string; language: string } = {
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
      if (!this._widget.isSubscribed) {
        this._widget.invalidateWatchKey();
        void this._widget.refresh();
      }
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
    const cleanEntryId = cleanText(entryId);

    try {
      if (modal.kind === "reboot") {
        const msg: { type: string; entry_id?: string; language: string } = {
          type: WS_COMMANDS.rebootGateway,
          language: lang,
        };
        if (cleanEntryId) msg.entry_id = cleanEntryId;
        this._armReloadHoldover();
        await hass.callWS(msg);
        if (gen !== this._gatewayActionGen || !this.isConnected) return;
        this._gatewayActionBusy = false;
        this._gatewayActionKind = null;
        this._closeGatewayConfirmModal();
        showToast(this._t("gateway_mgmt_reboot_toast"), { kind: "success", host: this, lang });
      } else {
        const msg: {
          type: string;
          slave: number;
          remove_from_ha: boolean;
          entry_id?: string;
          language: string;
        } = {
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
      if (!this._widget.isSubscribed) {
        this._widget.invalidateWatchKey();
        void this._widget.refresh();
      }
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

  private _toggleSelfTest(): void {
    const next = !this._selfTestExpanded;
    this._selfTestExpanded = next;
    saveDisclosureOpen(_SELFTEST_DISCLOSURE_ID, next, this);
    if (this._widget.data?.self_test?.status === "running") {
      this._selfTestUserCollapsedWhileRunning = !next;
    }
    if (!next) {
      this._selfTestError = null;
    }
  }

  private _dismissSelfTestError(): void {
    const restoreFocus = this.shadowRoot?.activeElement?.closest(".sh-selftest-error") !== null;
    this._selfTestError = null;
    if (restoreFocus) {
      focusShadowElement(this, [
        ".sh-selftest-cancel",
        ".sh-selftest-start",
        ".sh-selftest-toggle",
      ]);
    }
  }

  private async _startSelfTest(entryId: string | null): Promise<void> {
    const hass = this._widget.hass;
    if (!hass || this._selfTestSubmitting) return;
    const gen = ++this._selfTestGen;
    this._selfTestSubmitting = true;
    this._selfTestError = null;
    const cleanEntryId = cleanText(entryId);
    const lang = this._lang();
    const msg: { type: string; entry_id?: string; unit?: string; language: string } = {
      type: WS_COMMANDS.startSelfTest,
      language: lang,
    };
    if (cleanEntryId) {
      msg.entry_id = cleanEntryId;
    }
    if (this._selfTestTarget !== SELFTEST_TARGET_ALL) {
      msg.unit = this._selfTestTarget;
    }
    try {
      await hass.callWS(msg);
      if (gen !== this._selfTestGen || !this.isConnected) return;
      this._selfTestExpanded = true;
      this._selfTestUserCollapsedWhileRunning = false;
      showToast(this._t("selftest_toast_started"), { kind: "success", host: this, lang });
      if (!this._widget.isSubscribed) {
        this._widget.invalidateWatchKey();
        void this._widget.refresh();
      }
    } catch (err) {
      if (gen !== this._selfTestGen || !this.isConnected) return;
      const errMessage = extractHaErrorMessage(err, undefined, this._lang());
      this._selfTestError = errMessage;
      showToast(errMessage, { kind: "error", host: this, lang: this._lang() });
    } finally {
      if (gen === this._selfTestGen) {
        this._selfTestSubmitting = false;
      }
    }
  }

  private async _cancelSelfTest(entryId: string | null): Promise<void> {
    const hass = this._widget.hass;
    if (!hass || this._selfTestSubmitting) return;
    const gen = ++this._selfTestGen;
    this._selfTestSubmitting = true;
    this._selfTestError = null;
    const cleanEntryId = cleanText(entryId);
    const lang = this._lang();
    const msg: { type: string; entry_id?: string; language: string } = {
      type: WS_COMMANDS.cancelSelfTest,
      language: lang,
    };
    if (cleanEntryId) {
      msg.entry_id = cleanEntryId;
    }
    try {
      await hass.callWS(msg);
      if (gen !== this._selfTestGen || !this.isConnected) return;
      showToast(this._t("selftest_toast_cancelled"), { kind: "info", host: this, lang });
      if (!this._widget.isSubscribed) {
        this._widget.invalidateWatchKey();
        void this._widget.refresh();
      }
    } catch (err) {
      if (gen !== this._selfTestGen || !this.isConnected) return;
      const errMessage = extractHaErrorMessage(err, undefined, this._lang());
      this._selfTestError = errMessage;
      showToast(errMessage, { kind: "error", host: this, lang: this._lang() });
    } finally {
      if (gen === this._selfTestGen) {
        this._selfTestSubmitting = false;
      }
    }
  }

  private async _confirmResetCounters(resetEntityId: string): Promise<void> {
    const hass = this._widget.hass;
    if (!hass || this._resetting) return;
    const gen = ++this._resetGen;
    this._resetting = true;
    this._resetError = null;
    try {
      await callHaService(hass, "button", "press", {}, { entity_id: resetEntityId });
      if (gen !== this._resetGen || !this.isConnected) return;
      const restoreFocus = this._shouldRestoreConfirmFocus();
      this._resetConfirm.close(restoreFocus);
      this._resetError = null;
      showToast(this._t("reset_toast"), { kind: "success", host: this, lang: this._lang() });
      if (!this._widget.isSubscribed) {
        this._widget.invalidateWatchKey();
        void this._widget.refresh();
      }
    } catch (err) {
      if (gen !== this._resetGen || !this.isConnected) return;
      const errMessage = extractHaErrorMessage(err, undefined, this._lang());
      this._resetError = errMessage;
      showToast(errMessage, {
        kind: "error",
        host: this,
        lang: this._lang(),
      });
      if (this._resetConfirm.isOpen && this._shouldRestoreConfirmFocus()) {
        focusShadowElement(this, [".sh-confirm-submit", ".sh-confirm-cancel"]);
      }
    } finally {
      if (gen === this._resetGen) {
        this._resetting = false;
      }
    }
  }

  private _renderHeader(
    overall: OverallHealthKind,
    gw: SystemHealthGatewayPayload,
  ): TemplateResult | typeof nothing {
    if (this._config.show_header === false) return nothing;
    const spec = _OVERALL_PILL_SPEC[overall];
    return renderCardHeader({
      icon: "mdi:heart-pulse",
      badgeTone: systemHealthBadgeTone(overall),
      title: this._t("title"),
      heading: true,
      trailing: renderEntityChip(this, {
        icon: spec.icon,
        label: this._resolveLabel(spec),
        tone: spec.tone,
        entityId: overall === "offline" ? gw.entities.gateway_connectivity : undefined,
      }),
    });
  }

  private _renderResetControl(resetEntity: string | null): TemplateResult | typeof nothing {
    if (!resetEntity) return nothing;
    const isConfirming = this._resetConfirm.is("reset_counters");
    return html`
      <div class="sh-confirm-anchor" data-menu="reset">
        <button
          type="button"
          class="mv-btn-secondary sh-reset-trigger ${isConfirming ? "is-active" : ""}"
          aria-expanded=${isConfirming ? "true" : "false"}
          aria-controls=${isConfirming ? "sh-reset-confirm-bar" : nothing}
          ?disabled=${this._resetting}
          aria-busy=${this._resetting ? "true" : nothing}
          @click=${() => (isConfirming ? this._cancelResetConfirm() : this._openResetConfirm())}
        >
          <ha-icon icon="mdi:restart" aria-hidden="true"></ha-icon>
          <span>${this._t("reset_counters_btn")}</span>
        </button>
        ${
          isConfirming
            ? html`
                <div
                  id="sh-reset-confirm-bar"
                  class="mv-confirm-bar is-warn sh-reset-confirm-popout"
                  role="region"
                  aria-label=${this._t("reset_counters_btn")}
                  aria-describedby="sh-reset-confirm-prompt"
                  @keydown=${this._resetConfirm.handleKeydown}
                >
                  <span id="sh-reset-confirm-prompt">${this._t("reset_confirm_prompt")}</span>
                  <div class="mv-confirm-actions">
                    <button
                      type="button"
                      class="mv-btn-secondary sh-confirm-cancel"
                      ?disabled=${this._resetting}
                      @click=${() => this._cancelResetConfirm()}
                    >
                      ${this._common("cancel")}
                    </button>
                    <button
                      type="button"
                      class="mv-btn-secondary is-danger sh-confirm-submit"
                      ?disabled=${this._resetting}
                      aria-busy=${this._resetting ? "true" : nothing}
                      @click=${() => void this._confirmResetCounters(resetEntity)}
                    >
                      ${this._t("reset_confirm_btn")}
                    </button>
                  </div>
                </div>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderCumulativeSection(data: SystemHealthPayload): TemplateResult | typeof nothing {
    const lang = this._lang();
    const cum = data.cumulative;
    if (!cum.any_enabled) return nothing;
    const resetEntity = cleanEntityId(cum.reset_button_entity_id);
    const periodDate = formatShortDate(cum.period_started_at, lang);

    const tiles = _CUMULATIVE_TILE_SPECS.flatMap((spec) => {
      const value = cum[spec.field];
      return isNonNegativeFinite(value)
        ? [
            {
              label: this._t(spec.labelKey),
              value,
              entityId: ownGet(cum.entities, spec.entityKey),
            },
          ]
        : [];
    });

    return html`
      <div class="mv-disclosure sh-disclosure">
        <button
          type="button"
          class="mv-disclosure-btn sh-cumulative-toggle"
          aria-expanded=${this._cumulativeExpanded ? "true" : "false"}
          aria-controls=${this._cumulativeExpanded ? "sh-cumulative-panel" : nothing}
          @click=${() => {
            this._cumulativeUserToggled = true;
            this._cumulativeExpanded = !this._cumulativeExpanded;
            saveDisclosureOpen(_CUMULATIVE_DISCLOSURE_ID, this._cumulativeExpanded, this);
            if (!this._cumulativeExpanded) {
              this._resetConfirm.close(false);
              this._resetError = null;
            }
          }}
        >
          <span class="mv-disclosure-left">
            <ha-icon icon="mdi:counter" aria-hidden="true"></ha-icon>
            <span>${this._t("cumulative_title")}</span>
          </span>
          <span class="mv-disclosure-right">
            <span class="mv-chip is-compact is-info">${this._common("active")}</span>
            <ha-icon
              class="sh-chevron ${this._cumulativeExpanded ? "open" : ""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </span>
        </button>

        ${
          this._cumulativeExpanded
            ? html`
                <div id="sh-cumulative-panel" class="mv-disclosure-body">
                  ${
                    periodDate !== "—"
                      ? html`
                          <p class="sh-hint">
                            ${this._t("cumulative_since", { date: periodDate })}
                          </p>
                        `
                      : nothing
                  }
                  ${
                    tiles.length > 0
                      ? html`
                          <div class="mv-kpi-grid sh-cum-grid">
                            ${tiles.map((tile) =>
                              renderKpiTile(
                                this,
                                tile.label,
                                formatInteger(tile.value, lang),
                                "",
                                "muted",
                                tile.entityId,
                              ),
                            )}
                          </div>
                        `
                      : html`<p class="sh-hint">${this._t("cumulative_no_counters_hint")}</p>`
                  }
                  ${tiles.length > 0 ? this._renderResetControl(resetEntity ?? null) : nothing}
                  ${renderLiveRegion({
                    content: this._resetError
                      ? renderDismissibleErrorBox(
                          this._resetError,
                          this._common("close"),
                          () => this._dismissResetError(),
                          null,
                        )
                      : nothing,
                    role: "alert",
                    politeness: "assertive",
                    extraClass: "sh-reset-error",
                  })}
                </div>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderQuickLinks(data: SystemHealthPayload): TemplateResult | typeof nothing {
    const integrationUrl = safeInternalUrl(data.integration_url);
    const repairsUrl = safeInternalUrl(data.repairs_url);
    const gwUrl = safeInternalUrl(data.gateway?.device_url);
    const reportIssueUrl = normalizeSafeGitHubIssueUrl(data.issue_report_url);
    const links: Array<{ readonly url: string; readonly icon: string; readonly label: string }> =
      [];
    if (integrationUrl) {
      links.push({
        url: integrationUrl,
        icon: "mdi:tune",
        label: this._t("link_integration"),
      });
    }
    if (repairsUrl) {
      links.push({
        url: repairsUrl,
        icon: "mdi:wrench-outline",
        label: this._t("link_repairs"),
      });
    }
    if (gwUrl) {
      links.push({
        url: gwUrl,
        icon: "mdi:router-network",
        label: this._t("link_gateway"),
      });
    }
    if (links.length === 0 && !reportIssueUrl) return nothing;
    const reportLabel = this._t("link_report_problem");
    return html`
      <div class="sh-links-footer">
        ${links.map((link) => renderNavLink(this, link.url, link.icon, link.label))}
        ${
          reportIssueUrl
            ? html`
                <a
                  class="mv-btn-secondary sh-report-issue-link"
                  href=${reportIssueUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="${reportLabel} (${this._common("opens_in_new_tab")})"
                >
                  <ha-icon icon="mdi:bug-outline" aria-hidden="true"></ha-icon>
                  <span>${reportLabel}</span>
                  <ha-icon
                    class="mv-ext-link-icon"
                    icon="mdi:open-in-new"
                    aria-hidden="true"
                  ></ha-icon>
                </a>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderSupportFooter(): TemplateResult | typeof nothing {
    if (this._config.show_support_links === false) return nothing;
    const newTabLabel = this._common("opens_in_new_tab");
    return html`
      <div class="sh-support-footer">
        <span class="sh-support-prefix">${this._t("support_prefix")}</span>
        <span class="sh-support-links">
          ${renderExternalLink({
            href: _SUPPORT_SPONSORS_URL,
            label: this._t("support_sponsors"),
            newTabLabel,
          })}
          <span class="sh-support-sep" aria-hidden="true">·</span>
          ${renderExternalLink({
            href: _SUPPORT_KOFI_URL,
            label: this._t("support_kofi"),
            newTabLabel,
          })}
        </span>
      </div>
    `;
  }

  private _renderDeviceConfigEntry(data: SystemHealthPayload): TemplateResult | typeof nothing {
    if (this._config.room_navigation_enabled === false) return nothing;
    const targetPath = this._config.device_config_path;
    if (!targetPath || data.units.length === 0) return nothing;
    const href = resolveRoomHref(targetPath, this);
    return html`
      <a
        class="sh-device-config-link"
        href=${href}
        @click=${(ev: MouseEvent) => handleSpaLinkClick(ev, targetPath)}
      >
        <span class="sh-device-config-main">
          <span class="sh-device-config-badge" aria-hidden="true">
            <ha-icon icon="mdi:tune-variant" aria-hidden="true"></ha-icon>
          </span>
          <span class="sh-device-config-label">${this._t("link_device_config")}</span>
        </span>
        <ha-icon
          class="mv-drill-icon sh-device-config-chevron"
          icon="mdi:chevron-right"
          aria-hidden="true"
        ></ha-icon>
      </a>
    `;
  }

  private _renderFooter(data: SystemHealthPayload): TemplateResult | typeof nothing {
    const deviceConfigEntry = this._renderDeviceConfigEntry(data);
    const quickLinks = this._renderQuickLinks(data);
    const supportFooter = this._renderSupportFooter();
    if (deviceConfigEntry === nothing && quickLinks === nothing && supportFooter === nothing) {
      return nothing;
    }
    return html`
      <div class="sh-footer">
        ${deviceConfigEntry}
        ${quickLinks}
        ${supportFooter}
      </div>
    `;
  }

  protected override render(): TemplateResult {
    const lang = this._lang();
    const { data, loading, error } = this._widget;
    const holdingOver =
      (!data?.found || !data.gateway) &&
      this._isInReloadHoldover() &&
      this._lastValidPayload !== null;
    const activeData = holdingOver ? this._lastValidPayload : data;
    const gateway = activeData?.found ? activeData.gateway : null;
    if (!activeData || !gateway) {
      return renderCardChromeState({
        loading,
        hasData: false,
        error,
        lang,
        skeletonHeights: [24, 72, 72],
        onRetry: this._widget.retry,
        emptyIcon: "mdi:heart-pulse",
        errorFirst: true,
      });
    }

    const overall = overallSystemHealth(activeData);
    const overallHealthy = overall === "healthy";
    const text = this._textHelper(lang);
    const serverNowMs = this._serverNow();
    const openPairing = (): void => {
      void this._openPairingDialog();
    };
    const toggleErrorDetail = (id: string): void => {
      this._toggleErrorDetail(id);
    };

    return html`
      <ha-card>
        ${this._renderHeader(overall, gateway)}
        ${
          holdingOver
            ? html`
                <div class="sh-reload-banner" role="status" aria-live="polite">
                  ${renderAlertRow({
                    severity: "info",
                    icon: "mdi:refresh",
                    title: this._t("reloading_banner"),
                  })}
                </div>
              `
            : nothing
        }
        ${renderPostLoadErrorBanner(
          error,
          this._common("retry"),
          this._widget.retry,
          "sh-post-error",
        )}
        <div class="sh-wrap">
          <div class="sh-col-gateway">
            ${renderGatewaySection({
              host: this,
              gw: gateway,
              overallHealthy,
              units: activeData.units,
              showHeader: this._config.show_header !== false,
              serverNowMs,
              expandedErrorDetails: this._expandedErrorDetails,
              text,
              onToggleErrorDetail: toggleErrorDetail,
            })}
            ${renderGatewayManagementSection({
              data: activeData,
              gw: gateway,
              holdingOver,
              expanded: this._gatewayMgmtExpanded,
              actionBusy: this._gatewayActionBusy,
              actionKind: this._gatewayActionKind,
              actionError: this._gatewayActionError,
              hasConfirmModal: this._gatewayConfirmModal !== null,
              acknowledgedPairingFailureKey: this._acknowledgedPairingFailureKey,
              text,
              onToggle: () => this._toggleGatewayMgmt(),
              onOpenPairing: openPairing,
              onSyncGatewayTime: (entryId) => void this._syncGatewayTime(entryId),
              onOpenRebootConfirm: () => this._openGatewayConfirmModal({ kind: "reboot" }),
              onDismissActionError: () => this._dismissGatewayActionError(),
            })}
          </div>
          <div class="sh-col-units">
            ${
              activeData.units.length > 0
                ? renderUnitsSection({
                    host: this,
                    data: activeData,
                    units: activeData.units,
                    holdingOver,
                    roomNavigationEnabled: this._config.room_navigation_enabled,
                    serverNowMs,
                    expandedUnits: this._expandedUnits,
                    expandedReadGroups: this._expandedReadGroups,
                    expandedErrorDetails: this._expandedErrorDetails,
                    gatewayActionBusy: this._gatewayActionBusy,
                    text,
                    onToggleUnit: (key) => this._toggleUnit(key),
                    onToggleReadGroups: (key) => this._toggleReadGroups(key),
                    onToggleErrorDetail: toggleErrorDetail,
                    onOpenUnbindModal: (modal) => this._openGatewayConfirmModal(modal),
                  })
                : renderEmptyUnitsBlock({
                    data: activeData,
                    gw: gateway,
                    holdingOver,
                    gatewayActionBusy: this._gatewayActionBusy,
                    acknowledgedPairingFailureKey: this._acknowledgedPairingFailureKey,
                    text,
                    onOpenPairing: openPairing,
                  })
            }
            ${renderSelfTestSection({
              data: activeData,
              expanded: this._selfTestExpanded,
              target: this._selfTestTarget,
              submitting: this._selfTestSubmitting,
              error: this._selfTestError,
              text,
              onToggle: () => this._toggleSelfTest(),
              onTargetChange: (next) => {
                this._selfTestTarget = next;
              },
              onStart: (entryId) => void this._startSelfTest(entryId),
              onCancel: (entryId) => void this._cancelSelfTest(entryId),
              onDismissError: () => this._dismissSelfTestError(),
            })}
            ${this._renderCumulativeSection(activeData)}
          </div>
          ${this._renderFooter(activeData)}
        </div>
        ${
          activeData.can_manage_gateway
            ? renderGatewayConfirmModal({
                entryId: activeData.entry_id,
                modal: this._gatewayConfirmModal,
                actionBusy: this._gatewayActionBusy,
                actionKind: this._gatewayActionKind,
                actionError: this._gatewayActionError,
                text,
                onCancelDialog: (ev) => this._onConfirmDialogCancel(ev),
                onCloseDialog: () => this._onConfirmDialogClose(),
                onCloseModal: () => this._closeGatewayConfirmModal(),
                onConfirmModal: (entryId) => void this._confirmGatewayModal(entryId),
                onDismissModalError: () => this._dismissConfirmModalError(),
              })
            : nothing
        }
        ${
          activeData.can_manage_gateway && this._pairingDialogLoaded
            ? html`
                <mv-pairing-dialog
                  .hass=${this._widget.hass}
                  .entryId=${activeData.entry_id}
                  .lang=${lang}
                  .pairing=${activeData.pairing}
                  .freeSlaves=${gateway.free_slaves}
                  .serverClockOffsetMs=${this._widget.clockOffsetMs}
                  .open=${this._pairingDialogOpen}
                  @mv-pairing-close=${() => {
                    this._pairingDialogOpen = false;
                  }}
                  @mv-pairing-failure-acknowledged=${(ev: CustomEvent<{ failureKey?: string }>) => {
                    this._acknowledgedPairingFailureKey =
                      ev.detail?.failureKey ?? pairingFailureKey(activeData.pairing);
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
                    if (!this._widget.isSubscribed) {
                      this._widget.invalidateWatchKey();
                      void this._widget.refresh();
                    }
                  }}
                  @mv-pairing-undone=${() => {
                    this._pairingDialogOpen = false;
                    if (!this._widget.isSubscribed) {
                      this._widget.invalidateWatchKey();
                      void this._widget.refresh();
                    }
                  }}
                  @mv-pairing-refresh=${() => {
                    if (!this._widget.isSubscribed) {
                      this._widget.invalidateWatchKey();
                      void this._widget.refresh();
                    }
                  }}
                ></mv-pairing-dialog>
              `
            : nothing
        }
      </ha-card>
    `;
  }
}
