/**
 * `custom:meltem-system-health-card` — Gateway Modbus link telemetry,
 * expandable unit communication health, opt-in cumulative counters, admin
 * quick links, and optional project support links for Meltem Modbus.
 */

import { html, nothing, type TemplateResult } from "lit";

import type { PairingCompletedEventDetail } from "../../components/pairing_dialog.ts";
import { ConfirmActionController } from "../../controllers/confirm_action.ts";
import { IntervalController } from "../../controllers/interval.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
import {
  SYSTEM_HEALTH_CARD_I18N,
  type SystemHealthCardI18nKey,
} from "../../generated/i18n/system_health.ts";
import type {
  GatewayPairingPayload,
  SystemHealthCumulativeCountersPayload,
  SystemHealthGatewayPayload,
  SystemHealthPayload,
  SystemHealthReadGroupPayload,
  SystemHealthSelfTestPayload,
  SystemHealthSelfTestStepPayload,
  SystemHealthSelfTestUnitPayload,
  SystemHealthUnitPayload,
  TransportErrorKind,
} from "../../generated/ws_types.ts";
import {
  formatDashSep,
  formatDecimal,
  formatInteger,
  formatPercent,
  ownGet,
} from "../../shared/format.ts";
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
  chipToneClass,
  renderAlertRow,
  renderCardChromeState,
  renderCardHeader,
  renderDismissibleErrorBox,
  renderEmptyState,
  renderEntityChip,
  renderExternalLink,
  renderLiveRegion,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta } from "../meta.ts";
import {
  buildEntityWatchKey,
  type ChipTone,
  callHaService,
  canNavigateRoom,
  dispatchMoreInfo,
  focusShadowElement,
  handleSpaLinkClick,
  resolveRoomHref,
  tCard,
} from "../shared.ts";
import {
  type BadgeTone,
  classifyReadGroup,
  formatAgeSeconds,
  formatGatewayHardwareSubtitle,
  formatRelativeAge,
  formatShortDate,
  formatSignedDeviation,
  formatWriteKeyLabel,
  gatewayClockChipSpec,
  isPairingActive,
  isPairingResumable,
  normalizeSafeGitHubIssueUrl,
  type OverallHealthKind,
  overallSystemHealth,
  pairingFailureKey,
  pairingStatusLabelKey,
  pairingStatusTone,
  partitionReadGroups,
  type ReadGroupStateKind,
  readGroupLabel,
  selfTestHasIssues,
  selfTestOverallTone,
  selfTestProgress,
  selfTestReasonLabelKey,
  selfTestStepLabelKey,
  selfTestStepTargetAirflow,
  selfTestSummaryBadgeKey,
  selfTestVerdictLabelKey,
  selfTestVerdictTone,
  shouldShowReadGroupError,
  shouldSuppressUnitErrorCallout,
  sortUnitsByUrgency,
  successRateTone,
  systemHealthBadgeTone,
  transportErrorLabelKey,
  transportLabelKey,
  type UnitHealthKind,
  unitHasFault,
  unitHealthStatus,
  unitNeedsAttention,
  unitWriteIssueTone,
  writeStatusBadge,
} from "./system-health-logic.ts";
import { SYSTEM_HEALTH_CARD_STYLES } from "./system-health-styles.ts";

export interface SystemHealthCardConfig {
  type?: string;
  show_header?: boolean;
  default_expand_diagnostics?: boolean;
  room_navigation_enabled?: boolean;
  device_config_path?: string;
  show_support_links?: boolean;
  language?: string;
}

type LabelSpec =
  | { readonly commonKey: CommonUiI18nKey; readonly cardKey?: never }
  | { readonly cardKey: SystemHealthCardI18nKey; readonly commonKey?: never };

const _WS_TYPE = "meltem_ventilation/system_health";
const _WS_SUB_TYPE = "meltem_ventilation/subscribe_system_health";
const _WS_START_SELF_TEST = "meltem_ventilation/start_self_test";
const _WS_CANCEL_SELF_TEST = "meltem_ventilation/cancel_self_test";
const _WS_UNBIND_UNIT = "meltem_ventilation/unbind_unit";
const _WS_SYNC_GATEWAY_TIME = "meltem_ventilation/sync_gateway_time_settings";
const _WS_REBOOT_GATEWAY = "meltem_ventilation/reboot_gateway";
const _SELFTEST_TARGET_ALL = "__all__";
const _CLOCK_TICK_MS = 10_000;
const _RELOAD_HOLDOVER_MS = 10_000;
const _COLLAPSED_READ_GROUP_LIMIT = 4;
const _SUPPORT_SPONSORS_URL = "https://github.com/sponsors/manndreas";
const _SUPPORT_KOFI_URL = "https://ko-fi.com/manndreas";

type GatewayConfirmModalState =
  { readonly kind: "reboot" } | { readonly kind: "unbind"; readonly unit: SystemHealthUnitPayload };

const _OVERALL_PILL_SPEC: Readonly<
  Record<OverallHealthKind, LabelSpec & { readonly tone: ChipTone; readonly icon: string }>
> = {
  offline: { tone: "error", icon: "mdi:lan-disconnect", commonKey: "gateway_offline" },
  attention: { tone: "warn", icon: "mdi:alert-outline", cardKey: "status_attention" },
  initializing: { tone: "info", icon: "mdi:progress-clock", cardKey: "overall_initializing" },
  waiting: { tone: "info", icon: "mdi:clock-outline", cardKey: "status_waiting" },
  healthy: { tone: "ok", icon: "mdi:check-circle-outline", cardKey: "status_healthy" },
};

const _UNIT_HEALTH_SPEC: Readonly<
  Record<UnitHealthKind, LabelSpec & { readonly tone: BadgeTone }>
> = {
  offline: { tone: "error", cardKey: "unit_status_offline" },
  fault: { tone: "error", cardKey: "unit_fault_badge" },
  stale: { tone: "warn", cardKey: "status_stale" },
  initializing: { tone: "muted", cardKey: "unit_initializing" },
  ok: { tone: "ok", cardKey: "unit_status_ok" },
  unknown: { tone: "muted", commonKey: "waiting" },
};

const _READ_GROUP_STATE_SPEC: Readonly<Record<ReadGroupStateKind, LabelSpec>> = {
  stale: { cardKey: "status_stale" },
  retrying: { cardKey: "group_retrying" },
  unsupported: { cardKey: "group_unsupported" },
  fresh: { cardKey: "group_fresh" },
  waiting: { commonKey: "waiting" },
};

const _UNIT_FAULT_SPECS: ReadonlyArray<{
  readonly flag: "error_status" | "device_fault" | "value_error_status" | "rf_comm_status";
  readonly icon: string;
  readonly labelKey: SystemHealthCardI18nKey;
}> = [
  { flag: "error_status", icon: "mdi:alert-circle-outline", labelKey: "fault_error_status" },
  { flag: "device_fault", icon: "mdi:alert-octagon-outline", labelKey: "device_fault" },
  { flag: "value_error_status", icon: "mdi:alert-outline", labelKey: "value_error" },
  { flag: "rf_comm_status", icon: "mdi:radio-tower", labelKey: "fault_rf_comm" },
];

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

function _isFiniteNumber(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function _isNonNegativeFinite(value: number | null | undefined): value is number {
  return _isFiniteNumber(value) && value >= 0;
}

function _isPositiveFinite(value: number | null | undefined): value is number {
  return _isFiniteNumber(value) && value > 0;
}

function _cleanText(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function _cleanEntityId(entityId: string | null | undefined): string | null {
  return _cleanText(entityId);
}

function _safeInternalUrl(url: string | null | undefined): string | null {
  return canNavigateRoom(url, false) ? url.trim() : null;
}

function _hasTimestamp(iso: string | null | undefined): boolean {
  return typeof iso === "string" && Number.isFinite(Date.parse(iso));
}

function _countStaleReadGroups(groups: readonly SystemHealthReadGroupPayload[]): number {
  let count = 0;
  for (const grp of groups) {
    if (classifyReadGroup(grp).state === "stale") count += 1;
  }
  return count;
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

function _safeDomId(key: string): string {
  return key.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function _badgeChipTone(tone: BadgeTone | "subtle" | undefined): ChipTone | "subtle" | undefined {
  return tone === "muted" ? undefined : tone;
}

function _hasEnabledCumulativeCounters(cum: SystemHealthCumulativeCountersPayload): boolean {
  return _CUMULATIVE_TILE_SPECS.some((spec) => _isNonNegativeFinite(cum[spec.field]));
}

function _connPresentation(connected: boolean | null): {
  readonly icon: string;
  readonly textKey: SystemHealthCardI18nKey;
} {
  if (connected === true) return { icon: "mdi:lan-connect", textKey: "conn_connected" };
  if (connected === false) return { icon: "mdi:lan-disconnect", textKey: "conn_disconnected" };
  return { icon: "mdi:lan-pending", textKey: "conn_unknown" };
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
  declare private _gatewayActionKind: "sync_tz" | "reboot" | "unbind" | null;
  declare private _gatewayActionError: string | null;
  declare private _gatewayConfirmModal: GatewayConfirmModalState | null;
  declare private _pairingDialogLoaded: boolean;
  declare private _pairingDialogOpen: boolean;
  declare private _nowMs: number;

  private readonly _clock: IntervalController;
  private readonly _resetConfirm: ConfirmActionController<"reset_counters">;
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
      subscribeType: _WS_SUB_TYPE,
      fallbackType: _WS_TYPE,
      initialConfig: {},
    });
    this._expandedUnits = new Set();
    this._expandedReadGroups = new Set();
    this._expandedErrorDetails = new Set();
    this._cumulativeExpanded = false;
    this._resetting = false;
    this._resetError = null;
    this._selfTestExpanded = false;
    this._selfTestTarget = _SELFTEST_TARGET_ALL;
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
  }

  public override connectedCallback(): void {
    super.connectedCallback();
    this._clock.ensure(this._refreshClock, _CLOCK_TICK_MS, {
      pauseWhenHidden: true,
      onVisible: this._refreshClock,
    });
    this._refreshClock();
  }

  public override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resetTransientResetState();
    this._resetTransientSelfTestState(false);
    this._resetTransientGatewayState(false);
    this._clearReloadHoldover();
    this._clock.stop();
  }

  protected override updated(changed: Map<PropertyKey, unknown>): void {
    super.updated(changed);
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
      this._selfTestTarget = _SELFTEST_TARGET_ALL;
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
    const nextEntryId = payload.found ? _cleanText(payload.entry_id) : null;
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
      if (this._selfTestTarget !== _SELFTEST_TARGET_ALL && !validKeys.has(this._selfTestTarget)) {
        this._selfTestTarget = _SELFTEST_TARGET_ALL;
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
        _cleanEntityId(payload.cumulative.reset_button_entity_id),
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
      const staleCount = _countStaleReadGroups(issueGroups);
      const allStale = staleCount === unit.read_groups.length;
      const unitStatus = unitHealthStatus(unit, gwOffline);
      const collapseAll =
        gwOffline || unitStatus === "offline" || unitStatus === "initializing" || allStale;
      if (collapseAll && !this._expandedReadGroups.has(unit.key)) continue;
      const showAll =
        collapseAll ||
        unit.read_groups.length <= _COLLAPSED_READ_GROUP_LIMIT ||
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
    const cleanUnit = _cleanText(unitName);
    return cleanUnit ? `${label}${formatDashSep(lang)}${cleanUnit}` : undefined;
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
    const cleanEntryId = _cleanText(entryId);
    const msg: { type: string; entry_id?: string; language: string } = {
      type: _WS_SYNC_GATEWAY_TIME,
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
    const cleanEntryId = _cleanText(entryId);

    try {
      if (modal.kind === "reboot") {
        const msg: { type: string; entry_id?: string; language: string } = {
          type: _WS_REBOOT_GATEWAY,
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
          type: _WS_UNBIND_UNIT,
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
    const cleanEntryId = _cleanText(entryId);
    const lang = this._lang();
    const msg: { type: string; entry_id?: string; unit?: string; language: string } = {
      type: _WS_START_SELF_TEST,
      language: lang,
    };
    if (cleanEntryId) {
      msg.entry_id = cleanEntryId;
    }
    if (this._selfTestTarget !== _SELFTEST_TARGET_ALL) {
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
    const cleanEntryId = _cleanText(entryId);
    const lang = this._lang();
    const msg: { type: string; entry_id?: string; language: string } = {
      type: _WS_CANCEL_SELF_TEST,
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

  private _renderNavLink(
    url: string,
    icon: string,
    label: string,
    options?: {
      readonly resolveRelative?: boolean;
      readonly ariaLabel?: string;
    },
  ): TemplateResult {
    const href = options?.resolveRelative ? resolveRoomHref(url, this) : url;
    return html`
      <a
        class="mv-btn-secondary"
        href=${href}
        aria-label=${options?.ariaLabel || nothing}
        @click=${(ev: MouseEvent) => handleSpaLinkClick(ev, url)}
      >
        <ha-icon icon=${icon} aria-hidden="true"></ha-icon>
        <span>${label}</span>
      </a>
    `;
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

  private _renderErrorCallout(opts: {
    readonly id: string;
    readonly primaryMessage: string | null;
    readonly technicalDetail: string | null;
    readonly pos: "start" | "end";
    readonly scopeLabel?: string;
  }): TemplateResult {
    const { id, primaryMessage, technicalDetail, pos, scopeLabel } = opts;
    const expanded = Boolean(technicalDetail) && this._expandedErrorDetails.has(id);
    const detailId = `sh-tech-detail-${_safeDomId(id)}`;
    const toggleLabel = expanded
      ? this._t("technical_details_hide")
      : this._t("technical_details_show");
    const toggleAriaLabel = scopeLabel
      ? this._scopedUnitLabel(toggleLabel, scopeLabel, this._lang())
      : undefined;

    return html`
      <div class="sh-callout-stack ${primaryMessage ? "" : `is-empty is-${pos}`}">
        <div
          class="mv-live-region sh-callout-live ${primaryMessage ? "" : "is-empty"}"
          role="status"
          aria-live="polite"
        >
          ${
            primaryMessage
              ? renderAlertRow({
                  severity: "warning",
                  icon: "mdi:alert-outline",
                  title: primaryMessage,
                  extraClass: "sh-callout",
                })
              : nothing
          }
        </div>
        ${
          primaryMessage && technicalDetail
            ? html`
                <button
                  type="button"
                  class="mv-chip sh-tech-toggle"
                  aria-expanded=${expanded ? "true" : "false"}
                  aria-controls=${expanded ? detailId : nothing}
                  aria-label=${toggleAriaLabel ?? nothing}
                  @click=${() => this._toggleErrorDetail(id)}
                >
                  <span>${toggleLabel}</span>
                  <ha-icon
                    class="mv-disclosure-chevron ${expanded ? "is-open" : ""}"
                    icon="mdi:chevron-down"
                    aria-hidden="true"
                  ></ha-icon>
                </button>
                ${
                  expanded
                    ? html`<div id=${detailId} class="sh-tech-detail">${technicalDetail}</div>`
                    : nothing
                }
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderResolvedErrorCallout(opts: {
    readonly id: string;
    readonly kind: TransportErrorKind | null | undefined;
    readonly rawError: string | null | undefined;
    readonly scope: "gateway" | "unit";
    readonly fallbackKey: "last_job_error" | "last_room_error";
    readonly pos: "start" | "end";
    readonly scopeLabel?: string;
  }): TemplateResult {
    const raw = _cleanText(opts.rawError);
    const labelKey = transportErrorLabelKey(opts.kind, opts.scope);
    let primaryMessage: string | null = null;
    let technicalDetail: string | null = null;
    if (labelKey) {
      primaryMessage = this._t(labelKey);
      technicalDetail = raw && raw !== primaryMessage ? raw : null;
    } else if (raw) {
      primaryMessage = this._t(opts.fallbackKey, { error: raw });
    }
    return this._renderErrorCallout({
      id: opts.id,
      primaryMessage,
      technicalDetail,
      pos: opts.pos,
      scopeLabel: opts.scopeLabel,
    });
  }

  private _renderGatewayOptionalChips(
    gw: SystemHealthGatewayPayload,
    lang: string,
  ): TemplateResult | typeof nothing {
    const optChips: TemplateResult[] = [];
    if (_isNonNegativeFinite(gw.rf_load_current_hour)) {
      optChips.push(
        renderEntityChip(this, {
          icon: "mdi:radio-tower",
          label: this._t("chip_rf_load", {
            value: formatPercent(gw.rf_load_current_hour, 2, lang),
          }),
          entityId: gw.entities.gateway_rf_load_current_hour,
        }),
      );
    }
    if (_isNonNegativeFinite(gw.rf_messages_current_hour)) {
      optChips.push(
        renderEntityChip(this, {
          icon: "mdi:message-processing-outline",
          label: this._t("chip_rf_messages", {
            count: formatInteger(gw.rf_messages_current_hour, lang),
          }),
          entityId: gw.entities.gateway_rf_messages_current_hour,
        }),
      );
    }
    if (_isPositiveFinite(gw.backoff_seconds)) {
      optChips.push(
        renderEntityChip(this, {
          icon: "mdi:clock-alert-outline",
          label: this._t("chip_backoff", {
            seconds: formatInteger(Math.max(1, Math.round(gw.backoff_seconds)), lang),
          }),
          tone: "warn",
        }),
      );
    }
    if (_isPositiveFinite(gw.consecutive_timeouts)) {
      optChips.push(
        renderEntityChip(this, {
          icon: "mdi:alert-outline",
          label: this._t("chip_timeouts", { count: formatInteger(gw.consecutive_timeouts, lang) }),
          tone: "warn",
        }),
      );
    }
    return optChips.length > 0 ? html`<div class="sh-chip-row">${optChips}</div>` : nothing;
  }

  private _renderGatewaySection(
    gw: SystemHealthGatewayPayload,
    overallHealthy: boolean,
    units: readonly SystemHealthUnitPayload[],
  ): TemplateResult {
    const lang = this._lang();
    const gwOffline = gw.connected === false;
    const omitDisconnectedChip = this._config.show_header !== false && gwOffline;
    const conn = _connPresentation(gw.connected);
    const connTone: ChipTone | "subtle" =
      gw.connected === true ? (overallHealthy ? "subtle" : "ok") : gwOffline ? "error" : "info";
    const rateTone: BadgeTone = gwOffline ? "muted" : successRateTone(gw.request_success_rate);
    const hasUnitCounts =
      _isNonNegativeFinite(gw.configured_unit_count) &&
      _isNonNegativeFinite(gw.available_unit_count);
    const hasOfflineOrFaultUnit = units.some((unit) => {
      const status = unitHealthStatus(unit, gwOffline);
      return status === "offline" || status === "fault";
    });
    const calmInitUnitsKpi = !gwOffline && gw.initializing === true && !hasOfflineOrFaultUnit;
    const unitsTone: BadgeTone =
      gwOffline || !hasUnitCounts || gw.configured_unit_count === 0
        ? "muted"
        : gw.available_unit_count < gw.configured_unit_count
          ? calmInitUnitsKpi
            ? "muted"
            : "warn"
          : "ok";
    const unitsValue = hasUnitCounts
      ? `${formatInteger(gw.available_unit_count, lang)}/${formatInteger(gw.configured_unit_count, lang)}`
      : "—";
    const unitsSub =
      hasUnitCounts &&
      _isNonNegativeFinite(gw.reported_device_count) &&
      gw.reported_device_count !== gw.configured_unit_count
        ? this._t("kpi_units_reported", {
            reported: formatInteger(gw.reported_device_count, lang),
          })
        : "";
    const respText = _isNonNegativeFinite(gw.mean_response_time_ms)
      ? `${formatInteger(gw.mean_response_time_ms, lang)}\u00a0ms`
      : "—";
    const rateText = formatPercent(gw.request_success_rate, 0, lang);
    const lastAnswerText = formatRelativeAge(gw.last_answer_iso, this._serverNow(), lang);
    const hasUptime = _isNonNegativeFinite(gw.uptime_days);
    const uptimeSub = hasUptime
      ? this._t("chip_uptime", { days: formatDecimal(gw.uptime_days, 1, lang) })
      : "";
    const lastAnswerEntity =
      _cleanEntityId(gw.entities.gateway_last_answer) ??
      (hasUptime ? _cleanEntityId(gw.entities.gateway_uptime) : null);
    const hwSubtitle = formatGatewayHardwareSubtitle(gw, lang);
    const clockSpec = gatewayClockChipSpec(gw.clock_status);

    return html`
      <section class="sh-section" aria-labelledby="sh-gateway-heading">
        <div class="sh-section-head">
          <div class="sh-section-title-group">
            <h3 id="sh-gateway-heading" class="sh-section-title">${this._t("gateway_heading")}</h3>
            ${hwSubtitle ? html`<span class="sh-gw-hw-sub">${hwSubtitle}</span>` : nothing}
          </div>
          <div class="sh-gateway-head-badges">
            <span class="mv-chip is-muted">
              ${this._t(transportLabelKey(gw.connection_type))}
            </span>
            ${
              clockSpec
                ? renderEntityChip(this, {
                    icon: clockSpec.icon,
                    label: this._t(clockSpec.labelKey),
                    tone: clockSpec.tone === "ok" && overallHealthy ? "subtle" : clockSpec.tone,
                  })
                : nothing
            }
            ${
              omitDisconnectedChip
                ? nothing
                : renderEntityChip(this, {
                    icon: conn.icon,
                    label: this._t(conn.textKey),
                    entityId: gw.entities.gateway_connectivity,
                    tone: connTone,
                  })
            }
          </div>
        </div>

        <div class="mv-kpi-grid sh-kpi-grid">
          ${this._renderKpiTile(
            this._t("kpi_units"),
            unitsValue,
            unitsSub,
            unitsTone,
            gw.entities.gateway_connected_devices,
          )}
          ${this._renderKpiTile(
            this._t("kpi_response_time"),
            respText,
            "",
            "muted",
            gw.entities.gateway_response_time,
          )}
          ${this._renderKpiTile(
            this._t("kpi_success_rate"),
            rateText,
            "",
            rateTone,
            gw.entities.gateway_success_rate,
          )}
          ${this._renderKpiTile(
            this._t("kpi_last_answer"),
            lastAnswerText,
            uptimeSub,
            "muted",
            lastAnswerEntity ?? undefined,
          )}
        </div>

        ${this._renderGatewayOptionalChips(gw, lang)}
        ${this._renderResolvedErrorCallout({
          id: "gateway",
          kind: gw.last_job_error_kind,
          rawError: gw.last_job_error,
          scope: "gateway",
          fallbackKey: "last_job_error",
          pos: "end",
          scopeLabel: this._t("gateway_heading"),
        })}
      </section>
    `;
  }

  private _renderKpiTile(
    label: string,
    value: string,
    sub: string,
    tone: BadgeTone,
    entityId?: string,
  ): TemplateResult {
    const tileToneClass = tone === "warn" ? " is-warn" : tone === "error" ? " is-error" : "";
    const showDot = tone === "ok" || tone === "warn" || tone === "error";
    const content = html`
      <span class="sh-kpi-label">${label}</span>
      <span class="sh-kpi-val-row">
        ${showDot ? html`<span class="sh-kpi-dot ${tone}" aria-hidden="true"></span>` : nothing}
        <span class="mv-kpi-val">${value}</span>
      </span>
      ${sub ? html`<span class="sh-kpi-sub">${sub}</span>` : nothing}
    `;
    const cleanEntityId = _cleanEntityId(entityId);
    if (cleanEntityId) {
      return html`
        <button
          type="button"
          class="mv-kpi-tile${tileToneClass}"
          @click=${() => dispatchMoreInfo(this, cleanEntityId)}
        >
          ${content}
        </button>
      `;
    }
    return html`<div class="mv-kpi-tile${tileToneClass}">${content}</div>`;
  }

  private _renderUnitsSection(
    data: SystemHealthPayload,
    units: readonly SystemHealthUnitPayload[],
    holdingOver: boolean,
  ): TemplateResult {
    const sortedUnits = sortUnitsByUrgency(units, data.gateway?.connected === false);
    return html`
      <section class="sh-section" aria-labelledby="sh-units-heading">
        <div class="sh-section-head">
          <h3 id="sh-units-heading" class="sh-section-title">${this._t("units_heading")}</h3>
        </div>
        <div class="sh-unit-list" role="list">
          ${sortedUnits.map((unit) => this._renderUnitRow(data, unit, holdingOver))}
        </div>
      </section>
    `;
  }

  private _renderUnitRow(
    data: SystemHealthPayload,
    unit: SystemHealthUnitPayload,
    holdingOver: boolean,
  ): TemplateResult {
    const lang = this._lang();
    const gatewayOffline = data.gateway?.connected === false;
    const health = unitHealthStatus(unit, gatewayOffline);
    const healthSpec = _UNIT_HEALTH_SPEC[health];
    const writeIssueTone = unitWriteIssueTone(unit);
    const hasWriteIssue = writeIssueTone !== null;
    const hasFaultFlag = unitHasFault(unit);
    const calmGatewayCascade =
      gatewayOffline && health === "offline" && !hasFaultFlag && !hasWriteIssue;
    const dotTone = calmGatewayCascade
      ? "muted"
      : health === "ok" && hasWriteIssue
        ? writeIssueTone === "error"
          ? "fault"
          : "stale"
        : health;
    const statusChipTone: BadgeTone = calmGatewayCascade ? "muted" : healthSpec.tone;
    const expanded = this._expandedUnits.has(unit.key);
    const panelId = `sh-unit-panel-${_safeDomId(unit.key)}`;
    const profileLabel = _cleanText(unit.profile_label);
    const slaveLabel = _isNonNegativeFinite(unit.slave)
      ? this._t("unit_address", { slave: formatInteger(unit.slave, lang) })
      : "";
    const addressLine = [slaveLabel, profileLabel].filter(Boolean).join(" · ");
    const rfParts: string[] = [];
    if (_isFiniteNumber(unit.rf_signal_strength)) {
      rfParts.push(this._t("unit_rf_rssi", { rssi: formatInteger(unit.rf_signal_strength, lang) }));
    }
    if (_isNonNegativeFinite(unit.rf_last_seen_age_seconds)) {
      rfParts.push(
        this._t("unit_rf_age", { age: formatAgeSeconds(unit.rf_last_seen_age_seconds, lang) }),
      );
    }

    return html`
      <div class="sh-unit-item" role="listitem">
        <button
          type="button"
          class="sh-unit-summary"
          aria-expanded=${expanded ? "true" : "false"}
          aria-controls=${expanded ? panelId : nothing}
          @click=${() => this._toggleUnit(unit.key)}
        >
          <span class="sh-unit-left">
            <span class="sh-dot ${dotTone}" aria-hidden="true"></span>
            <span class="sh-unit-text">
              <span class="sh-unit-name-line">
                <span class="sh-unit-name">${unit.name}</span>
                ${addressLine ? html`<span class="sh-unit-slave">${addressLine}</span>` : nothing}
              </span>
              ${
                rfParts.length > 0
                  ? html`<span class="sh-unit-sub">${rfParts.join(" · ")}</span>`
                  : nothing
              }
            </span>
          </span>

          <span class="sh-unit-right">
            ${
              health === "ok" && hasWriteIssue
                ? html`<span class="mv-chip is-compact${chipToneClass(writeIssueTone)}">${this._t("write_issue_badge")}</span>`
                : html`
                    ${
                      health !== "fault" && hasFaultFlag
                        ? html`<span class="mv-chip is-compact is-error">${this._t("unit_fault_badge")}</span>`
                        : nothing
                    }
                    ${
                      hasWriteIssue
                        ? html`<span class="mv-chip is-compact${chipToneClass(writeIssueTone)}">${this._t("write_issue_badge")}</span>`
                        : nothing
                    }
                    ${
                      (health === "fault" || health === "unknown") &&
                      unit.data_health_stale === true
                        ? html`<span class="mv-chip is-compact is-warn">${this._t("status_stale")}</span>`
                        : nothing
                    }
                    <span class="mv-chip is-compact${chipToneClass(_badgeChipTone(statusChipTone))}">
                      ${this._resolveLabel(healthSpec)}
                    </span>
                  `
            }
            <ha-icon
              class="sh-chevron ${expanded ? "open" : ""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </span>
        </button>

        ${expanded ? this._renderUnitDetails(data, unit, panelId, holdingOver) : nothing}
      </div>
    `;
  }

  private _renderUnitTelemetryChips(
    unit: SystemHealthUnitPayload,
    health: UnitHealthKind,
    gatewayOffline: boolean,
    lang: string,
    nowMs: number,
  ): TemplateResult | typeof nothing {
    const chips: TemplateResult[] = [];
    for (const spec of _UNIT_FAULT_SPECS) {
      if (unit[spec.flag] === true) {
        const label = this._t(spec.labelKey);
        chips.push(
          renderEntityChip(this, {
            icon: spec.icon,
            label,
            entityId: ownGet(unit.entities, spec.flag),
            ariaLabel: this._scopedUnitLabel(label, unit.name, lang),
            tone: "error",
          }),
        );
      }
    }
    const connEntity = _cleanEntityId(unit.entities.connectivity);
    if (connEntity && !(gatewayOffline && health === "offline")) {
      const conn = _connPresentation(unit.connectivity);
      const label = this._t(conn.textKey);
      chips.push(
        renderEntityChip(this, {
          icon: conn.icon,
          label,
          entityId: connEntity,
          ariaLabel: this._scopedUnitLabel(label, unit.name, lang),
          tone: unit.connectivity === false ? "error" : undefined,
        }),
      );
    }
    const dataHealthEntity = _cleanEntityId(unit.entities.data_health);
    if (
      !(health === "offline" && unit.data_health_stale === true) &&
      (unit.data_health_stale !== null || dataHealthEntity)
    ) {
      const dhKey: SystemHealthCardI18nKey =
        unit.data_health_stale === true
          ? "unit_chip_data_stale"
          : unit.data_health_stale === false
            ? "unit_chip_data_fresh"
            : "unit_chip_data_health";
      const label = this._t(dhKey);
      chips.push(
        renderEntityChip(this, {
          icon: "mdi:heart-pulse",
          label,
          entityId: dataHealthEntity ?? undefined,
          ariaLabel: this._scopedUnitLabel(label, unit.name, lang),
          tone: unit.data_health_stale === true ? "warn" : undefined,
        }),
      );
    }
    const lastUpdateEntity = _cleanEntityId(unit.entities.last_successful_update);
    const lastUpdateAge = formatRelativeAge(unit.last_successful_update, nowMs, lang);
    if (lastUpdateAge !== "—" || lastUpdateEntity) {
      const label = this._t("unit_chip_updated", { age: lastUpdateAge });
      chips.push(
        renderEntityChip(this, {
          icon: "mdi:clock-check-outline",
          label,
          entityId: lastUpdateEntity,
          ariaLabel: this._scopedUnitLabel(label, unit.name, lang),
        }),
      );
    }
    return chips.length > 0 ? html`<div class="sh-chip-row">${chips}</div>` : nothing;
  }

  private _renderReadGroupRow(
    grp: SystemHealthReadGroupPayload,
    unit: SystemHealthUnitPayload,
    gw: SystemHealthGatewayPayload | null | undefined,
    lang: string,
    nowMs: number,
  ): TemplateResult {
    const cls = classifyReadGroup(grp);
    const stateText = this._resolveLabel(_READ_GROUP_STATE_SPEC[cls.state]);
    const hasFailures = _isPositiveFinite(grp.consecutive_failures);
    const groupError = shouldShowReadGroupError(grp, unit, gw) ? _cleanText(grp.last_error) : null;
    const metaParts: string[] = [];
    if (hasFailures) {
      metaParts.push(
        this._t("group_failures", { count: formatInteger(grp.consecutive_failures, lang) }),
      );
    }
    if (groupError) {
      metaParts.push(groupError);
    }
    return html`
      <div class="sh-group-row ${cls.isWarnRow ? "is-warn" : ""}" role="listitem">
        <div class="sh-group-top">
          <span class="sh-group-name">${readGroupLabel(grp.group, lang)}</span>
          <span class="sh-group-age">
            ${formatRelativeAge(grp.last_successful_read, nowMs, lang)}
          </span>
          <span class="mv-chip is-compact${chipToneClass(_badgeChipTone(cls.tone))}">
            ${stateText}
          </span>
        </div>
        ${
          metaParts.length > 0
            ? html`<div class="sh-group-meta">${metaParts.join(" · ")}</div>`
            : nothing
        }
      </div>
    `;
  }

  private _renderReadGroupsBlock(
    unit: SystemHealthUnitPayload,
    gw: SystemHealthGatewayPayload | null | undefined,
    lang: string,
    nowMs: number,
  ): TemplateResult | typeof nothing {
    if (unit.read_groups.length === 0) return nothing;
    const { issueGroups, waitingGroups, healthyGroups } = partitionReadGroups(unit.read_groups);
    const total = unit.read_groups.length;
    const gwOffline = gw?.connected === false;
    const unitStatus = unitHealthStatus(unit, gwOffline);
    const unitOffline = unitStatus === "offline";
    const unitInitializing = unitStatus === "initializing";
    const staleCount = _countStaleReadGroups(issueGroups);
    const allStale = total > 0 && staleCount === total;
    const collapseAll = gwOffline || unitOffline || unitInitializing || allStale;
    const isExpanded = this._expandedReadGroups.has(unit.key);
    const gridId = `sh-unit-groups-${_safeDomId(unit.key)}`;

    let visibleGroups: readonly SystemHealthReadGroupPayload[];
    let summaryText: string;
    let summaryTone: BadgeTone;
    let showToggle: boolean;
    let toggleExpanded: boolean;
    let toggleLabel: string;

    if (collapseAll) {
      toggleExpanded = isExpanded;
      visibleGroups = isExpanded ? [...issueGroups, ...waitingGroups, ...healthyGroups] : [];
      if (gwOffline) {
        if (allStale) {
          summaryText = this._t(
            total === 1 ? "read_groups_all_stale_gateway_one" : "read_groups_all_stale_gateway",
            {
              total: formatInteger(total, lang),
            },
          );
        } else {
          summaryText =
            staleCount > 0
              ? this._t(
                  staleCount === 1
                    ? "read_groups_gateway_offline_stale_one"
                    : "read_groups_gateway_offline_stale",
                  { stale: formatInteger(staleCount, lang) },
                )
              : this._t("read_groups_gateway_offline_fresh", {
                  fresh: formatInteger(healthyGroups.length, lang),
                  total: formatInteger(total, lang),
                });
        }
        summaryTone = "muted";
      } else if (unitInitializing) {
        const waitingCount = total - healthyGroups.length;
        summaryText =
          waitingCount > 0
            ? this._t(
                waitingCount === 1 ? "read_groups_initializing_one" : "read_groups_initializing",
                { waiting: formatInteger(waitingCount, lang) },
              )
            : this._t("read_groups_summary_ok", {
                fresh: formatInteger(healthyGroups.length, lang),
                total: formatInteger(total, lang),
              });
        summaryTone = "muted";
      } else if (allStale) {
        summaryText = this._t(total === 1 ? "read_groups_all_stale_one" : "read_groups_all_stale", {
          total: formatInteger(total, lang),
        });
        summaryTone = "warn";
      } else {
        summaryText =
          staleCount > 0
            ? this._t(
                staleCount === 1
                  ? "read_groups_unit_offline_stale_one"
                  : "read_groups_unit_offline_stale",
                { stale: formatInteger(staleCount, lang) },
              )
            : this._t("read_groups_unit_offline_fresh", {
                fresh: formatInteger(healthyGroups.length, lang),
                total: formatInteger(total, lang),
              });
        summaryTone = "warn";
      }
      showToggle = true;
      toggleLabel = isExpanded
        ? this._t("read_groups_hide_details")
        : this._t("read_groups_show_details", { count: formatInteger(total, lang) });
    } else {
      toggleExpanded = total <= _COLLAPSED_READ_GROUP_LIMIT || isExpanded;
      visibleGroups = toggleExpanded
        ? [...issueGroups, ...waitingGroups, ...healthyGroups]
        : [...issueGroups, ...waitingGroups];
      summaryText =
        issueGroups.length > 0
          ? this._t(
              issueGroups.length === 1
                ? "read_groups_summary_issues_one"
                : "read_groups_summary_issues",
              {
                issues: formatInteger(issueGroups.length, lang),
                fresh: formatInteger(healthyGroups.length, lang),
                total: formatInteger(total, lang),
              },
            )
          : this._t("read_groups_summary_ok", {
              fresh: formatInteger(healthyGroups.length, lang),
              total: formatInteger(total, lang),
            });
      summaryTone =
        issueGroups.length > 0 ? "warn" : healthyGroups.length === total ? "ok" : "muted";
      showToggle = total > _COLLAPSED_READ_GROUP_LIMIT && healthyGroups.length > 0;
      toggleLabel = toggleExpanded
        ? this._t("read_groups_hide_healthy")
        : this._t("read_groups_show_all", { count: formatInteger(total, lang) });
    }

    return html`
      <div class="sh-groups-block">
        <div class="sh-groups-head">
          <span class="sh-subhead">${this._t("read_groups_label")}</span>
          <span class="sh-groups-head-right">
            <span class="mv-chip is-compact${chipToneClass(_badgeChipTone(summaryTone))}">
              ${summaryText}
            </span>
            ${
              showToggle
                ? html`
                    <button
                      type="button"
                      class="mv-chip sh-groups-toggle"
                      aria-expanded=${toggleExpanded ? "true" : "false"}
                      aria-controls=${visibleGroups.length > 0 ? gridId : nothing}
                      aria-label=${this._scopedUnitLabel(toggleLabel, unit.name, lang) ?? nothing}
                      @click=${() => this._toggleReadGroups(unit.key)}
                    >
                      <span>${toggleLabel}</span>
                      <ha-icon
                        class="mv-disclosure-chevron ${toggleExpanded ? "is-open" : ""}"
                        icon="mdi:chevron-down"
                        aria-hidden="true"
                      ></ha-icon>
                    </button>
                  `
                : nothing
            }
          </span>
        </div>
        ${
          visibleGroups.length > 0
            ? html`
                <div id=${gridId} class="sh-group-grid" role="list">
                  ${visibleGroups.map((grp) =>
                    this._renderReadGroupRow(grp, unit, gw, lang, nowMs),
                  )}
                </div>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderUnitDetails(
    data: SystemHealthPayload,
    unit: SystemHealthUnitPayload,
    panelId: string,
    holdingOver: boolean,
  ): TemplateResult {
    const lang = this._lang();
    const nowMs = this._serverNow();
    const gatewayOffline = data.gateway?.connected === false;
    const health = unitHealthStatus(unit, gatewayOffline);
    const canNav = canNavigateRoom(unit.navigation_path, this._config.room_navigation_enabled);
    const deviceUrl = _safeInternalUrl(unit.device_url);
    const suppressCallout = shouldSuppressUnitErrorCallout(unit, data.gateway);
    const fallbackEntity =
      _cleanEntityId(unit.entities.connectivity) ??
      _cleanEntityId(unit.entities.data_health) ??
      _cleanEntityId(unit.entities.error_status);
    const canUnbind = data.can_manage_gateway === true;
    const unbindDisabled =
      holdingOver ||
      this._gatewayActionBusy ||
      gatewayOffline ||
      data.self_test?.status === "running" ||
      isPairingActive(data.pairing);
    const hasActions = canNav || Boolean(fallbackEntity) || Boolean(deviceUrl) || canUnbind;
    const openRoomLabel = this._t("open_room");
    const openDetailsLabel = this._common("open_details");
    const openDeviceLabel = this._t("open_device");
    const unbindLabel = this._t("unit_unbind_btn");

    return html`
      <div id=${panelId} class="sh-unit-details">
        ${
          suppressCallout
            ? this._renderErrorCallout({
                id: `unit:${unit.key}`,
                primaryMessage: null,
                technicalDetail: null,
                pos: "start",
              })
            : this._renderResolvedErrorCallout({
                id: `unit:${unit.key}`,
                kind: unit.last_room_error_kind,
                rawError: unit.last_room_error,
                scope: "unit",
                fallbackKey: "last_room_error",
                pos: "start",
                scopeLabel: unit.name,
              })
        }

        ${this._renderUnitTelemetryChips(unit, health, gatewayOffline, lang, nowMs)}
        ${this._renderReadGroupsBlock(unit, data.gateway, lang, nowMs)}

        ${
          unit.recent_writes.length > 0
            ? html`
                <div>
                  <div class="sh-subhead">${this._t("writes_label")}</div>
                  <div class="sh-writes-list" role="list">
                    ${unit.recent_writes.map((wr) => {
                      const badge = writeStatusBadge(wr.status, lang);
                      const writeError = _cleanText(wr.last_error);
                      return html`
                        <div class="sh-write-row" role="listitem">
                          <span>${formatWriteKeyLabel(wr.write_key, lang)}</span>
                          <span class="mv-chip is-compact${chipToneClass(_badgeChipTone(badge.tone))}">
                            ${badge.label}
                          </span>
                          ${
                            writeError
                              ? html`<span class="sh-write-err">${writeError}</span>`
                              : nothing
                          }
                        </div>
                      `;
                    })}
                  </div>
                </div>
              `
            : nothing
        }

        ${
          hasActions
            ? html`
                <div class="sh-detail-actions">
                  ${
                    canNav
                      ? this._renderNavLink(
                          unit.navigation_path.trim(),
                          "mdi:arrow-right",
                          openRoomLabel,
                          {
                            resolveRelative: true,
                            ariaLabel: this._scopedUnitLabel(openRoomLabel, unit.name, lang),
                          },
                        )
                      : fallbackEntity
                        ? html`
                            <button
                              type="button"
                              class="mv-btn-secondary"
                              aria-label=${
                                this._scopedUnitLabel(openDetailsLabel, unit.name, lang) ?? nothing
                              }
                              @click=${() => dispatchMoreInfo(this, fallbackEntity)}
                            >
                              <ha-icon icon="mdi:information-outline" aria-hidden="true"></ha-icon>
                              <span>${openDetailsLabel}</span>
                            </button>
                          `
                        : nothing
                  }
                  ${
                    deviceUrl
                      ? this._renderNavLink(deviceUrl, "mdi:cog-outline", openDeviceLabel, {
                          ariaLabel: this._scopedUnitLabel(openDeviceLabel, unit.name, lang),
                        })
                      : nothing
                  }
                  ${
                    canUnbind
                      ? html`
                          <button
                            type="button"
                            class="mv-btn-secondary is-danger"
                            data-action="unbind"
                            ?disabled=${unbindDisabled}
                            aria-label=${this._scopedUnitLabel(unbindLabel, unit.name, lang) ?? nothing}
                            @click=${() => this._openGatewayConfirmModal({ kind: "unbind", unit })}
                          >
                            <ha-icon icon="mdi:link-variant-off" aria-hidden="true"></ha-icon>
                            <span>${unbindLabel}</span>
                          </button>
                        `
                      : nothing
                  }
                </div>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderResetControl(resetEntity: string | null): TemplateResult | typeof nothing {
    if (!resetEntity) return nothing;
    if (this._resetConfirm.is("reset_counters")) {
      return html`
        <div
          id="sh-reset-confirm-bar"
          class="mv-confirm-bar is-warn"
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
      `;
    }
    return html`
      <div>
        <button
          type="button"
          class="mv-btn-secondary sh-reset-trigger"
          ?disabled=${this._resetting}
          aria-busy=${this._resetting ? "true" : nothing}
          @click=${() => this._openResetConfirm()}
        >
          <ha-icon icon="mdi:restart" aria-hidden="true"></ha-icon>
          <span>${this._t("reset_counters_btn")}</span>
        </button>
      </div>
    `;
  }

  private _renderSelfTestMeasurement(
    measured: number | null | undefined,
    deviation: number | null | undefined,
    lang: string,
  ): TemplateResult | string {
    if (!_isFiniteNumber(measured)) return "—";
    const measuredText = formatInteger(measured, lang);
    const devText =
      _isFiniteNumber(deviation) && Math.round(deviation) !== 0
        ? formatSignedDeviation(deviation, lang)
        : "";
    return devText
      ? html`${measuredText} <span class="sh-selftest-dev">(${devText})</span>`
      : measuredText;
  }

  private _renderSelfTestStepRow(
    step: SystemHealthSelfTestStepPayload,
    lang: string,
  ): TemplateResult {
    const stepLabel = this._common(selfTestStepLabelKey(step.step));
    const targetText = `${formatInteger(step.target_airflow, lang)}\u00a0${this._common("m3h_unit")}`;
    const verdictTone = selfTestVerdictTone(step.verdict);
    const verdictLabel = this._t(selfTestVerdictLabelKey(step.verdict));
    const detailKey = selfTestReasonLabelKey(step.detail);
    const detailTitle = detailKey ? this._t(detailKey) : (_cleanText(step.detail) ?? "");

    return html`
      <tr>
        <td>${stepLabel}</td>
        <td>${targetText}</td>
        <td>${this._renderSelfTestMeasurement(step.supply_measured, step.supply_deviation, lang)}</td>
        <td>${this._renderSelfTestMeasurement(step.extract_measured, step.extract_deviation, lang)}</td>
        <td>
          <span
            class="mv-chip is-compact${chipToneClass(_badgeChipTone(verdictTone))}"
            title=${detailTitle || nothing}
          >
            ${verdictLabel}
          </span>
        </td>
      </tr>
    `;
  }

  private _renderSelfTestUnitCard(
    unit: SystemHealthSelfTestUnitPayload,
    lang: string,
  ): TemplateResult {
    const verdictTone = selfTestVerdictTone(unit.verdict);
    const verdictLabel = this._t(selfTestVerdictLabelKey(unit.verdict));
    const slaveLabel = _isNonNegativeFinite(unit.slave)
      ? this._t("unit_address", { slave: formatInteger(unit.slave, lang) })
      : "";
    const rawReason = _cleanText(unit.skip_reason) ?? _cleanText(unit.abort_reason);
    const reasonKey = selfTestReasonLabelKey(rawReason);
    const reasonText = reasonKey ? this._t(reasonKey) : rawReason;
    const restoreError = _cleanText(unit.restore_error);

    return html`
      <div class="sh-selftest-unit" role="listitem">
        <div class="sh-selftest-unit-head">
          <span class="sh-selftest-unit-name-line">
            <span class="sh-unit-name">${unit.name}</span>
            ${slaveLabel ? html`<span class="sh-unit-slave">${slaveLabel}</span>` : nothing}
          </span>
          <span class="sh-selftest-unit-badges">
            <span class="mv-chip is-compact${chipToneClass(_badgeChipTone(verdictTone))}">
              ${verdictLabel}
            </span>
            ${
              unit.verdict !== "skipped"
                ? html`
                    <span class="mv-chip is-compact${unit.restored ? " is-muted" : " is-error"}">
                      ${this._t(unit.restored ? "selftest_restored" : "selftest_restore_failed")}
                    </span>
                  `
                : nothing
            }
          </span>
        </div>

        ${reasonText ? html`<p class="sh-hint sh-selftest-reason">${reasonText}</p>` : nothing}
        ${
          restoreError
            ? html`
                <p class="sh-hint sh-selftest-restore-err">
                  ${this._t("selftest_restore_error", { error: restoreError })}
                </p>
              `
            : nothing
        }

        ${
          unit.steps.length > 0
            ? html`
                <table class="sh-selftest-table">
                  <caption class="mv-sr-only">
                    ${this._t("selftest_table_caption", { unit: unit.name })}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">${this._t("selftest_col_step")}</th>
                      <th scope="col">${this._t("selftest_col_target")}</th>
                      <th scope="col">${this._t("selftest_col_supply")}</th>
                      <th scope="col">${this._t("selftest_col_extract")}</th>
                      <th scope="col">${this._t("selftest_col_result")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${unit.steps.map((step) => this._renderSelfTestStepRow(step, lang))}
                  </tbody>
                </table>
              `
            : nothing
        }
      </div>
    `;
  }

  private _formatSelfTestProgressText(
    st: SystemHealthSelfTestPayload,
    units: readonly SystemHealthUnitPayload[],
    currentUnitIndex: number,
    lang: string,
  ): string {
    const currentUnit = st.current_room_key
      ? units.find((u) => u.key === st.current_room_key)
      : undefined;
    const unitName = _cleanText(currentUnit?.name) ?? _cleanText(st.current_room_key);
    const totalUnits = _isPositiveFinite(st.total_units) ? Math.trunc(st.total_units) : 1;
    if (unitName && st.current_step) {
      return this._t("selftest_progress_step", {
        unit: unitName,
        step: this._common(selfTestStepLabelKey(st.current_step)),
        target: formatInteger(selfTestStepTargetAirflow(st.current_step), lang),
        done: formatInteger(currentUnitIndex, lang),
        total: formatInteger(totalUnits, lang),
      });
    }
    if (unitName) {
      return this._t("selftest_progress_unit", {
        unit: unitName,
        done: formatInteger(currentUnitIndex, lang),
        total: formatInteger(totalUnits, lang),
      });
    }
    return this._t("selftest_status_running");
  }

  private _renderGatewayManagementSection(
    data: SystemHealthPayload,
    gw: SystemHealthGatewayPayload,
    holdingOver: boolean,
  ): TemplateResult | typeof nothing {
    if (!data.can_manage_gateway) return nothing;
    const lang = this._lang();
    const pairing: GatewayPairingPayload | null = data.pairing;
    const resumable = isPairingResumable(pairing);
    const failureKey = pairingFailureKey(pairing);
    const hasUnackedFailure =
      failureKey !== null && failureKey !== this._acknowledgedPairingFailureKey;
    const showPairingStatus = (resumable || hasUnackedFailure) && pairing !== null;
    const pairingActive = isPairingActive(pairing);
    const selfTestRunning = data.self_test?.status === "running";
    const gatewayOffline = gw.connected === false;
    const freeSlots = _isNonNegativeFinite(gw.free_slot_count) ? gw.free_slot_count : 0;
    const maxUnits = _isPositiveFinite(gw.max_units) ? gw.max_units : 15;
    const pairingBadgeTone = showPairingStatus ? pairingStatusTone(pairing.status) : undefined;
    const pairingBadgeText = showPairingStatus
      ? this._t(pairingStatusLabelKey(pairing.status))
      : null;
    const pairDisabled =
      holdingOver ||
      this._gatewayActionBusy ||
      selfTestRunning ||
      gatewayOffline ||
      (!showPairingStatus && freeSlots === 0);
    const otherActionsDisabled =
      holdingOver || this._gatewayActionBusy || selfTestRunning || gatewayOffline || pairingActive;

    return html`
      <div class="mv-disclosure sh-disclosure">
        <button
          type="button"
          class="mv-disclosure-btn sh-gw-mgmt-toggle"
          aria-expanded=${this._gatewayMgmtExpanded ? "true" : "false"}
          aria-controls=${this._gatewayMgmtExpanded ? "sh-gw-mgmt-panel" : nothing}
          @click=${() => this._toggleGatewayMgmt()}
        >
          <span class="mv-disclosure-left">
            <ha-icon icon="mdi:router-wireless-settings" aria-hidden="true"></ha-icon>
            <span>${this._t("gateway_mgmt_title")}</span>
          </span>
          <span class="mv-disclosure-right">
            ${
              pairingBadgeText
                ? html`
                    <span class="mv-chip is-compact${chipToneClass(_badgeChipTone(pairingBadgeTone))}">
                      ${pairingBadgeText}
                    </span>
                  `
                : html`
                    <span class="mv-chip is-compact is-muted">
                      ${this._t("gateway_mgmt_slots", {
                        free: formatInteger(freeSlots, lang),
                        max: formatInteger(maxUnits, lang),
                      })}
                    </span>
                  `
            }
            <ha-icon
              class="sh-chevron ${this._gatewayMgmtExpanded ? "open" : ""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </span>
        </button>

        ${
          this._gatewayMgmtExpanded
            ? html`
                <div id="sh-gw-mgmt-panel" class="mv-disclosure-body">
                  <p class="sh-hint">${this._t("gateway_mgmt_hint")}</p>
                  ${
                    selfTestRunning
                      ? html`<p class="sh-hint">${this._t("gateway_mgmt_selftest_blocked")}</p>`
                      : nothing
                  }
                  <div class="sh-gw-mgmt-actions">
                    <button
                      type="button"
                      class="mv-btn-primary sh-gw-mgmt-pair"
                      ?disabled=${pairDisabled}
                      @click=${() => void this._openPairingDialog()}
                    >
                      <ha-icon
                        icon=${showPairingStatus ? "mdi:radio-tower" : "mdi:plus-circle-outline"}
                        aria-hidden="true"
                      ></ha-icon>
                      <span>
                        ${
                          showPairingStatus && pairingBadgeText
                            ? this._t("gateway_mgmt_resume_pairing", {
                                status: pairingBadgeText,
                              })
                            : this._t("gateway_mgmt_pair_btn")
                        }
                      </span>
                    </button>
                    <button
                      type="button"
                      class="mv-btn-secondary"
                      data-action="sync-tz"
                      ?disabled=${otherActionsDisabled}
                      aria-busy=${this._gatewayActionKind === "sync_tz" ? "true" : nothing}
                      @click=${() => void this._syncGatewayTime(data.entry_id)}
                    >
                      <ha-icon icon="mdi:clock-sync-outline" aria-hidden="true"></ha-icon>
                      <span>
                        ${this._t(
                          this._gatewayActionKind === "sync_tz"
                            ? "gateway_mgmt_syncing_tz"
                            : "gateway_mgmt_sync_tz_btn",
                        )}
                      </span>
                    </button>
                    <button
                      type="button"
                      class="mv-btn-secondary is-danger"
                      data-action="reboot"
                      ?disabled=${otherActionsDisabled}
                      aria-busy=${this._gatewayActionKind === "reboot" ? "true" : nothing}
                      @click=${() => this._openGatewayConfirmModal({ kind: "reboot" })}
                    >
                      <ha-icon icon="mdi:restart" aria-hidden="true"></ha-icon>
                      <span>
                        ${this._t(
                          this._gatewayActionKind === "reboot"
                            ? "gateway_mgmt_rebooting"
                            : "gateway_mgmt_reboot_btn",
                        )}
                      </span>
                    </button>
                  </div>
                  ${renderLiveRegion({
                    content:
                      this._gatewayActionError && !this._gatewayConfirmModal
                        ? renderDismissibleErrorBox(
                            this._gatewayActionError,
                            this._common("close"),
                            () => this._dismissGatewayActionError(),
                            null,
                          )
                        : nothing,
                    role: "alert",
                    politeness: "assertive",
                    extraClass: "sh-gw-mgmt-error",
                  })}
                </div>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderEmptyUnitsBlock(
    data: SystemHealthPayload,
    gw: SystemHealthGatewayPayload,
    holdingOver: boolean,
  ): TemplateResult | typeof nothing {
    if (!data.can_manage_gateway) {
      return renderEmptyState(this._common("no_units"), "mdi:air-filter");
    }
    const pairing = data.pairing;
    const resumable = isPairingResumable(pairing);
    const failureKey = pairingFailureKey(pairing);
    const hasUnackedFailure =
      failureKey !== null && failureKey !== this._acknowledgedPairingFailureKey;
    const showPairingStatus = (resumable || hasUnackedFailure) && pairing !== null;
    const statusText =
      showPairingStatus && pairing ? this._t(pairingStatusLabelKey(pairing.status)) : null;
    const disabled =
      holdingOver ||
      this._gatewayActionBusy ||
      gw.connected === false ||
      data.self_test?.status === "running";

    return html`
      <div class="sh-empty-onboarding">
        <div class="sh-empty-onboarding-head">
          <ha-icon icon="mdi:radio-tower" aria-hidden="true"></ha-icon>
          <h3 class="sh-empty-onboarding-title">${this._t("empty_units_onboarding_title")}</h3>
        </div>
        <p class="sh-hint">${this._t("empty_units_onboarding_body")}</p>
        <button
          type="button"
          class="mv-btn-primary"
          data-action="pair-first"
          ?disabled=${disabled}
          @click=${() => void this._openPairingDialog()}
        >
          <ha-icon icon=${showPairingStatus ? "mdi:radio-tower" : "mdi:plus-circle-outline"} aria-hidden="true"></ha-icon>
          <span>
            ${
              showPairingStatus && statusText
                ? this._t("gateway_mgmt_resume_pairing", { status: statusText })
                : this._t("gateway_mgmt_pair_first_btn")
            }
          </span>
        </button>
      </div>
    `;
  }

  private _renderConfirmModal(entryId: string | null): TemplateResult {
    const modal = this._gatewayConfirmModal;
    const lang = this._lang();
    const title =
      modal?.kind === "reboot"
        ? this._t("gateway_mgmt_reboot_title")
        : modal?.kind === "unbind"
          ? this._t("unit_unbind_title", { unit: modal.unit.name })
          : "";
    const body =
      modal?.kind === "reboot"
        ? this._t("gateway_mgmt_reboot_body")
        : modal?.kind === "unbind"
          ? this._t("unit_unbind_body", {
              unit: modal.unit.name,
              address: this._t("unit_address", { slave: formatInteger(modal.unit.slave, lang) }),
            })
          : "";
    const confirmLabel =
      modal?.kind === "reboot"
        ? this._t(
            this._gatewayActionKind === "reboot"
              ? "gateway_mgmt_rebooting"
              : "gateway_mgmt_reboot_confirm",
          )
        : modal?.kind === "unbind"
          ? this._t(
              this._gatewayActionKind === "unbind" ? "unit_unbind_busy" : "unit_unbind_confirm",
            )
          : "";

    return html`
      <dialog
        class="sh-confirm-dialog"
        aria-labelledby=${modal ? "sh-confirm-dialog-title" : nothing}
        aria-describedby=${modal ? "sh-confirm-dialog-body" : nothing}
        @cancel=${(ev: Event) => this._onConfirmDialogCancel(ev)}
        @close=${() => this._onConfirmDialogClose()}
      >
        ${
          modal
            ? html`
                <div class="sh-dialog-surface">
                  <h1 id="sh-confirm-dialog-title" class="sh-dialog-title">${title}</h1>
                  <p id="sh-confirm-dialog-body" class="sh-dialog-body">${body}</p>
                  ${renderLiveRegion({
                    content: this._gatewayActionError
                      ? renderDismissibleErrorBox(
                          this._gatewayActionError,
                          this._common("close"),
                          () => this._dismissConfirmModalError(),
                          null,
                        )
                      : nothing,
                    role: "alert",
                    politeness: "assertive",
                    extraClass: "sh-dialog-error",
                  })}
                  <div class="sh-dialog-actions">
                    <button
                      type="button"
                      class="mv-btn-secondary sh-dialog-cancel"
                      ?autofocus=${true}
                      ?disabled=${this._gatewayActionBusy}
                      @click=${() => this._closeGatewayConfirmModal()}
                    >
                      ${this._common("cancel")}
                    </button>
                    <button
                      type="button"
                      class="mv-btn-secondary is-danger"
                      data-action="confirm-modal"
                      ?disabled=${this._gatewayActionBusy}
                      aria-busy=${this._gatewayActionBusy ? "true" : nothing}
                      @click=${() => void this._confirmGatewayModal(entryId)}
                    >
                      ${confirmLabel}
                    </button>
                  </div>
                </div>
              `
            : nothing
        }
      </dialog>
    `;
  }

  private _renderSelfTestSection(data: SystemHealthPayload): TemplateResult | typeof nothing {
    const st = data.self_test;
    if (!st) return nothing;
    if (data.units.length === 0 && st.units.length === 0) return nothing;
    const lang = this._lang();
    const isRunning = st.status === "running";
    const pairingActive = isPairingActive(data.pairing);
    const gatewayOffline = data.gateway?.connected === false;
    const gatewayInitializing = !gatewayOffline && data.gateway?.initializing === true;
    const summaryKey = selfTestSummaryBadgeKey(st);
    const summaryTone = selfTestOverallTone(st);
    const unitsBySlave = [...data.units].sort(
      (a, b) => (_isFiniteNumber(a.slave) ? a.slave : 0) - (_isFiniteNumber(b.slave) ? b.slave : 0),
    );
    const progress = isRunning ? selfTestProgress(st) : null;
    const progressText = progress
      ? this._formatSelfTestProgressText(st, data.units, progress.currentUnitIndex, lang)
      : "";
    const lastRunDate = formatShortDate(st.finished_at ?? st.started_at, lang);
    const showIssueHint =
      selfTestHasIssues(st) && Boolean(normalizeSafeGitHubIssueUrl(data.issue_report_url));

    return html`
      <div class="mv-disclosure sh-disclosure">
        <button
          type="button"
          class="mv-disclosure-btn sh-selftest-toggle"
          aria-expanded=${this._selfTestExpanded ? "true" : "false"}
          aria-controls=${this._selfTestExpanded ? "sh-selftest-panel" : nothing}
          @click=${() => this._toggleSelfTest()}
        >
          <span class="mv-disclosure-left">
            <ha-icon icon="mdi:check-decagram-outline" aria-hidden="true"></ha-icon>
            <span>${this._t("selftest_title")}</span>
          </span>
          <span class="mv-disclosure-right">
            ${
              summaryKey
                ? html`
                    <span class="mv-chip is-compact${chipToneClass(_badgeChipTone(summaryTone ?? undefined))}">
                      ${this._t(summaryKey)}
                    </span>
                  `
                : nothing
            }
            <ha-icon
              class="sh-chevron ${this._selfTestExpanded ? "open" : ""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </span>
        </button>

        ${
          this._selfTestExpanded
            ? html`
                <div id="sh-selftest-panel" class="mv-disclosure-body">
                  <p class="sh-hint">${this._t("selftest_hint")}</p>
                  ${
                    gatewayOffline && !isRunning
                      ? html`<p class="sh-hint">${this._t("selftest_offline_hint")}</p>`
                      : gatewayInitializing && !isRunning
                        ? renderAlertRow({
                            severity: "info",
                            icon: "mdi:progress-clock",
                            title: this._t("selftest_initializing_hint"),
                          })
                        : nothing
                  }
                  <div class="sh-selftest-controls">
                    <label class="sh-selftest-label" for="sh-selftest-target">
                      ${this._t("selftest_target_label")}
                    </label>
                    <div class="sh-selftest-control-row">
                      <select
                        id="sh-selftest-target"
                        class="mv-select sh-selftest-select"
                        .value=${this._selfTestTarget}
                        ?disabled=${isRunning || this._selfTestSubmitting || data.units.length === 0}
                        @change=${(ev: Event) => {
                          const el = ev.currentTarget as HTMLSelectElement;
                          const next = el.value || _SELFTEST_TARGET_ALL;
                          this._selfTestTarget = next;
                          if (el.value !== next) el.value = next;
                        }}
                      >
                        <option
                          value=${_SELFTEST_TARGET_ALL}
                          ?selected=${this._selfTestTarget === _SELFTEST_TARGET_ALL}
                        >
                          ${this._t("selftest_target_all")}
                        </option>
                        ${unitsBySlave.map((unit) => {
                          const slaveTag = _isNonNegativeFinite(unit.slave)
                            ? ` (${this._t("unit_address", { slave: formatInteger(unit.slave, lang) })})`
                            : "";
                          return html`
                            <option
                              value=${unit.key}
                              ?selected=${this._selfTestTarget === unit.key}
                            >
                              ${unit.name}${slaveTag}
                            </option>
                          `;
                        })}
                      </select>
                      ${
                        isRunning
                          ? html`
                              <button
                                type="button"
                                class="mv-btn-secondary is-danger sh-selftest-cancel"
                                ?disabled=${this._selfTestSubmitting}
                                aria-busy=${this._selfTestSubmitting ? "true" : nothing}
                                @click=${() => void this._cancelSelfTest(data.entry_id)}
                              >
                                <ha-icon icon="mdi:stop-circle-outline" aria-hidden="true"></ha-icon>
                                <span>
                                  ${this._t(
                                    this._selfTestSubmitting
                                      ? "selftest_cancelling"
                                      : "selftest_cancel_btn",
                                  )}
                                </span>
                              </button>
                            `
                          : html`
                              <button
                                type="button"
                                class="mv-btn-secondary sh-selftest-start"
                                ?disabled=${!st.can_run || this._selfTestSubmitting || gatewayOffline || gatewayInitializing || pairingActive}
                                aria-busy=${this._selfTestSubmitting ? "true" : nothing}
                                @click=${() => void this._startSelfTest(data.entry_id)}
                              >
                                <ha-icon icon="mdi:play-circle-outline" aria-hidden="true"></ha-icon>
                                <span>
                                  ${this._t(
                                    this._selfTestSubmitting
                                      ? "selftest_starting"
                                      : "selftest_start_btn",
                                  )}
                                </span>
                              </button>
                            `
                      }
                    </div>
                  </div>

                  ${
                    progress
                      ? html`
                          <div class="sh-selftest-progress-wrap">
                            <progress
                              class="sh-selftest-progress"
                              max=${progress.totalSteps}
                              value=${progress.completedSteps}
                              aria-label=${progressText}
                            ></progress>
                            <p
                              class="sh-hint sh-selftest-progress-text"
                              role="status"
                              aria-live="polite"
                            >
                              ${progressText}
                            </p>
                          </div>
                        `
                      : nothing
                  }

                  ${renderLiveRegion({
                    content: this._selfTestError
                      ? renderDismissibleErrorBox(
                          this._selfTestError,
                          this._common("close"),
                          () => this._dismissSelfTestError(),
                          null,
                        )
                      : nothing,
                    role: "alert",
                    politeness: "assertive",
                    extraClass: "sh-selftest-error",
                  })}

                  ${
                    st.units.length > 0
                      ? html`
                          ${
                            lastRunDate !== "—"
                              ? html`
                                  <p class="sh-hint">
                                    ${this._t("selftest_last_run", { date: lastRunDate })}
                                  </p>
                                `
                              : nothing
                          }
                          <div class="sh-selftest-results" role="list">
                            ${st.units.map((unit) => this._renderSelfTestUnitCard(unit, lang))}
                          </div>
                          ${
                            showIssueHint
                              ? html`
                                  <p class="sh-hint sh-selftest-issue-hint">
                                    ${this._t("selftest_issue_hint")}
                                  </p>
                                `
                              : nothing
                          }
                        `
                      : nothing
                  }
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
    const resetEntity = _cleanEntityId(cum.reset_button_entity_id);
    const periodDate = formatShortDate(cum.period_started_at, lang);

    const tiles = _CUMULATIVE_TILE_SPECS.flatMap((spec) => {
      const value = cum[spec.field];
      return _isNonNegativeFinite(value)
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
                              this._renderKpiTile(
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
                  ${tiles.length > 0 ? this._renderResetControl(resetEntity) : nothing}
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
    const integrationUrl = _safeInternalUrl(data.integration_url);
    const repairsUrl = _safeInternalUrl(data.repairs_url);
    const gwUrl = _safeInternalUrl(data.gateway?.device_url);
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
        ${links.map((link) => this._renderNavLink(link.url, link.icon, link.label))}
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
            ${this._renderGatewaySection(gateway, overallHealthy, activeData.units)}
            ${this._renderGatewayManagementSection(activeData, gateway, holdingOver)}
          </div>
          <div class="sh-col-units">
            ${
              activeData.units.length > 0
                ? this._renderUnitsSection(activeData, activeData.units, holdingOver)
                : this._renderEmptyUnitsBlock(activeData, gateway, holdingOver)
            }
            ${this._renderSelfTestSection(activeData)}
            ${this._renderCumulativeSection(activeData)}
          </div>
          ${this._renderFooter(activeData)}
        </div>
        ${activeData.can_manage_gateway ? this._renderConfirmModal(activeData.entry_id) : nothing}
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
