/**
 * `custom:meltem-system-health-card` — Gateway Modbus link telemetry,
 * expandable unit communication health, unit self-test, opt-in cumulative
 * counters, and diagnostic quick links for Meltem Modbus.
 */

import { html, nothing, type TemplateResult } from "lit";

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
  renderCardChromeState,
  renderCardHeader,
  renderDismissibleErrorBox,
  renderEntityChip,
  renderLiveRegion,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { isPairingActive } from "../gateway_status.ts";
import { cardMeta } from "../meta.ts";
import { PopoutPositionController } from "../popout_position.ts";
import {
  buildEntityWatchKey,
  type ChipTone,
  callHaService,
  canNavigateRoom,
  focusShadowElement,
  handleSpaLinkClick,
  normalizeCardLocale,
  resolveRoomHref,
  tCard,
} from "../shared.ts";
import {
  cleanText,
  isNonNegativeFinite,
  type LabelSpec,
  renderGatewaySection,
  renderKpiTile,
  renderNavLink,
  type SystemHealthTextHelper,
  safeInternalUrl,
} from "./system-health-gateway.ts";
import {
  classifyReadGroup,
  extractIssueReportPreview,
  formatShortDate,
  normalizeSafeGitHubIssueUrl,
  type OverallHealthKind,
  overallSystemHealth,
  partitionReadGroups,
  selfTestProgress,
  systemHealthBadgeTone,
  unitHealthStatus,
  unitShouldAutoExpand,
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
  settings_path?: string;
  language?: string;
}

const _CLOCK_TICK_MS = 10_000;
const _CUMULATIVE_DISCLOSURE_ID = "system_health:cumulative";
const _SELFTEST_DISCLOSURE_ID = "system_health:selftest";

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
    _issueReportOpen: { state: true },
    _issueReportCopied: { state: true },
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
  declare private _issueReportOpen: boolean;
  declare private _issueReportCopied: boolean;
  declare private _nowMs: number;

  private readonly _clock: IntervalController;
  private readonly _resetConfirm: ConfirmActionController<"reset_counters">;
  private readonly _selfTestConfirm: ConfirmActionController<"start_selftest">;
  private readonly _outsidePointer: OutsidePointerController;
  private readonly _popoutPosition: PopoutPositionController;
  private readonly _toggledUnits = new Set<string>();
  private _cumulativeUserToggled = false;
  private _lastDefaultExpandDiag: boolean | undefined;
  private _lastEntryId: string | null = null;
  private _resetGen = 0;
  private _selfTestGen = 0;
  private _selfTestWasRunning = false;
  private _selfTestUserCollapsedWhileRunning = false;
  private _selfTestHighWaterSteps = 0;
  private _selfTestRunKey: string | null = null;
  private _issueCopyTimer: ReturnType<typeof setTimeout> | null = null;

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
    this._issueReportOpen = false;
    this._issueReportCopied = false;
    this._nowMs = Date.now();
    this._clock = new IntervalController(this);
    this._resetConfirm = new ConfirmActionController(this, {
      isBusy: () => this._resetting,
      onCancel: () => {
        this._resetError = null;
      },
    });
    this._selfTestConfirm = new ConfirmActionController(this, {
      isBusy: () => this._selfTestSubmitting,
      onCancel: () => {
        this._selfTestError = null;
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
    this._resetIssueReportState();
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
  }

  protected override _normalizeConfig(raw: Record<string, unknown>): SystemHealthCardConfig {
    const rawDeviceConfigPath = cleanConfigString(raw.device_config_path);
    const rawSettingsPath = cleanConfigString(raw.settings_path);
    return {
      type: cleanConfigString(raw.type),
      show_header: cleanOptionalBoolean(raw.show_header),
      default_expand_diagnostics: cleanOptionalBoolean(raw.default_expand_diagnostics),
      room_navigation_enabled: cleanOptionalBoolean(raw.room_navigation_enabled),
      device_config_path: canNavigateRoom(rawDeviceConfigPath, true)
        ? rawDeviceConfigPath
        : undefined,
      settings_path: canNavigateRoom(rawSettingsPath, true) ? rawSettingsPath : undefined,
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
      this._resetIssueReportState();
    }
  }

  private _resetIssueReportState(): void {
    if (this._issueCopyTimer !== null) {
      clearTimeout(this._issueCopyTimer);
      this._issueCopyTimer = null;
    }
    this._issueReportOpen = false;
    this._issueReportCopied = false;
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
    this._selfTestConfirm.close(false);
    this._selfTestError = null;
    if (resetScope) {
      this._selfTestExpanded = false;
      this._selfTestTarget = SELFTEST_TARGET_ALL;
      this._selfTestWasRunning = false;
      this._selfTestUserCollapsedWhileRunning = false;
      this._selfTestHighWaterSteps = 0;
      this._selfTestRunKey = null;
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

    if (entryChanged || !payload.found || !payload.gateway) {
      this._resetTransientResetState();
      this._resetTransientSelfTestState(true);
      this._resetIssueReportState();
      this._toggledUnits.clear();
      if (this._expandedUnits.size > 0) this._expandedUnits = new Set();
      if (this._expandedReadGroups.size > 0) this._expandedReadGroups = new Set();
      if (this._expandedErrorDetails.size > 0) this._expandedErrorDetails = new Set();
    }
    if (payload.found && payload.gateway) {
      if (this._issueReportOpen && !normalizeSafeGitHubIssueUrl(payload.issue_report_url)) {
        this._resetIssueReportState();
      }
      const validKeys = new Set(payload.units.map((u) => u.key));
      if (this._selfTestTarget !== SELFTEST_TARGET_ALL && !validKeys.has(this._selfTestTarget)) {
        this._selfTestTarget = SELFTEST_TARGET_ALL;
        this._selfTestConfirm.close(false);
      }
      const st = payload.self_test;
      const gwOffline = payload.gateway.connected === false;
      const gwInitializing = !gwOffline && payload.gateway.initializing === true;
      const pairingActive = isPairingActive(payload.pairing);
      if (!st) {
        this._selfTestExpanded = false;
        this._selfTestError = null;
        this._selfTestConfirm.close(false);
        this._selfTestWasRunning = false;
        this._selfTestUserCollapsedWhileRunning = false;
        this._selfTestHighWaterSteps = 0;
        this._selfTestRunKey = null;
      } else if (st.status === "running") {
        const runKey = cleanText(st.started_at) ?? "__running__";
        if (!this._selfTestWasRunning || runKey !== this._selfTestRunKey) {
          this._selfTestUserCollapsedWhileRunning = false;
          this._selfTestHighWaterSteps = 0;
          this._selfTestRunKey = runKey;
        }
        this._selfTestHighWaterSteps = selfTestProgress(
          st,
          this._selfTestHighWaterSteps,
        ).completedSteps;
        this._selfTestConfirm.close(false);
        if (!this._selfTestUserCollapsedWhileRunning) {
          this._selfTestExpanded = true;
        }
        this._selfTestWasRunning = true;
      } else {
        this._selfTestWasRunning = false;
        this._selfTestUserCollapsedWhileRunning = false;
        this._selfTestHighWaterSteps = 0;
        this._selfTestRunKey = null;
        if (!st.can_run || gwOffline || gwInitializing || pairingActive) {
          this._selfTestConfirm.close(false);
        }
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
      for (const unit of payload.units) {
        if (
          unitShouldAutoExpand(unit, gwOffline) &&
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

  private _toggleSelfTest(): void {
    const next = !this._selfTestExpanded;
    this._selfTestExpanded = next;
    saveDisclosureOpen(_SELFTEST_DISCLOSURE_ID, next, this);
    if (this._widget.data?.self_test?.status === "running") {
      this._selfTestUserCollapsedWhileRunning = !next;
    }
    if (!next) {
      this._selfTestConfirm.close(false);
      this._selfTestError = null;
    }
  }

  private _openSelfTestConfirm(): void {
    if (this._selfTestSubmitting) return;
    this._selfTestError = null;
    this._selfTestConfirm.open("start_selftest", {
      open: ".sh-selftest-confirm-cancel",
      returnPrimary: ".sh-selftest-start",
      returnFallback: ".sh-selftest-toggle",
    });
  }

  private _cancelSelfTestConfirm(): void {
    if (this._selfTestSubmitting || !this._selfTestConfirm.isOpen) return;
    const restoreFocus =
      this.shadowRoot?.activeElement?.closest("#sh-selftest-confirm-bar") !== null;
    this._selfTestError = null;
    this._selfTestConfirm.close(restoreFocus);
  }

  private _toggleIssueReport(): void {
    const next = !this._issueReportOpen;
    this._issueReportOpen = next;
    this._issueReportCopied = false;
    if (!next && this._issueCopyTimer !== null) {
      clearTimeout(this._issueCopyTimer);
      this._issueCopyTimer = null;
    }
  }

  private async _copyIssueReport(previewText: string, safeUrl: string): Promise<void> {
    const textToCopy = previewText || safeUrl;
    const lang = this._lang();
    const isDe = normalizeCardLocale(lang) === "de";
    try {
      if (typeof navigator?.clipboard?.writeText !== "function") {
        throw new Error(this._common("unavailable"));
      }
      await navigator.clipboard.writeText(textToCopy);
      if (!this.isConnected) return;
      this._issueReportCopied = true;
      if (this._issueCopyTimer !== null) clearTimeout(this._issueCopyTimer);
      this._issueCopyTimer = setTimeout(() => {
        this._issueCopyTimer = null;
        this._issueReportCopied = false;
      }, 2500);
      showToast(
        isDe ? "Diagnosebericht in die Zwischenablage kopiert" : "Diagnostics copied to clipboard",
        { kind: "success", host: this, lang },
      );
    } catch (err) {
      if (!this.isConnected) return;
      const reason = extractHaErrorMessage(err, undefined, lang);
      showToast(
        isDe ? `Kopieren fehlgeschlagen: ${reason}` : `Could not copy diagnostics: ${reason}`,
        { kind: "error", host: this, lang },
      );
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
      this._selfTestConfirm.close(false);
      this._selfTestExpanded = true;
      this._selfTestUserCollapsedWhileRunning = false;
      showToast(this._t("selftest_toast_started"), { kind: "success", host: this, lang });
      if (!this._widget.isSubscribed) {
        this._widget.invalidateWatchKey();
        void this._widget.refresh();
      }
    } catch (err) {
      if (gen !== this._selfTestGen || !this.isConnected) return;
      this._selfTestConfirm.close(false);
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
      const result: unknown = await hass.callWS(msg);
      if (gen !== this._selfTestGen || !this.isConnected) return;
      const alreadyFinished =
        result !== null &&
        typeof result === "object" &&
        "cancelled" in result &&
        (result as { cancelled?: unknown }).cancelled === false;
      const toastText = alreadyFinished
        ? normalizeCardLocale(lang) === "de"
          ? "Selbsttest ist bereits beendet"
          : "Self-test already finished"
        : this._t("selftest_toast_cancelled");
      showToast(toastText, { kind: "info", host: this, lang });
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

  private _renderQuickLinks(
    data: SystemHealthPayload,
    safeIssueUrl: string | null,
  ): TemplateResult | typeof nothing {
    const repairsUrl = safeInternalUrl(data.repairs_url);
    const gwUrl = safeInternalUrl(data.gateway?.device_url);
    const links: Array<{ readonly url: string; readonly icon: string; readonly label: string }> =
      [];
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
    if (links.length === 0 && !safeIssueUrl) return nothing;
    const reportLabel = this._t("link_report_problem");
    return html`
      <div class="sh-links-footer">
        ${links.map((link) => renderNavLink(this, link.url, link.icon, link.label))}
        ${
          safeIssueUrl
            ? html`
                <button
                  type="button"
                  class="mv-btn-secondary sh-report-issue-trigger ${this._issueReportOpen ? "is-active" : ""}"
                  aria-expanded=${this._issueReportOpen ? "true" : "false"}
                  aria-controls=${this._issueReportOpen ? "sh-issue-report-panel" : nothing}
                  @click=${() => this._toggleIssueReport()}
                >
                  <ha-icon icon="mdi:bug-outline" aria-hidden="true"></ha-icon>
                  <span>${reportLabel}</span>
                  <ha-icon
                    class="sh-chevron ${this._issueReportOpen ? "open" : ""}"
                    icon="mdi:chevron-down"
                    aria-hidden="true"
                  ></ha-icon>
                </button>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderIssueReportPanel(
    safeIssueUrl: string | null,
    lang: string,
  ): TemplateResult | typeof nothing {
    if (!this._issueReportOpen || !safeIssueUrl) return nothing;
    const isDe = normalizeCardLocale(lang) === "de";
    const preview = extractIssueReportPreview(safeIssueUrl);
    const reportLabel = this._t("link_report_problem");
    const openLabel = isDe ? "Auf GitHub öffnen" : "Open on GitHub";
    const copyLabel = this._issueReportCopied
      ? isDe
        ? "Kopiert"
        : "Copied"
      : isDe
        ? "Diagnose kopieren"
        : "Copy diagnostics";
    const hintText = isDe
      ? "Anonymisierte Diagnosedaten werden vorab zusammengestellt (ohne Zugangsdaten oder Hostnamen) und erst beim Öffnen an GitHub übertragen."
      : "Anonymized diagnostics are prepared on demand (no credentials or hostnames) and are only sent if you open GitHub.";

    return html`
      <div
        id="sh-issue-report-panel"
        class="sh-issue-report-panel"
        role="region"
        aria-label=${reportLabel}
      >
        <p class="sh-hint">${hintText}</p>
        ${preview ? html`<pre class="sh-issue-preview">${preview}</pre>` : nothing}
        <div class="sh-issue-report-actions">
          <a
            class="mv-btn-secondary sh-report-issue-link"
            href=${safeIssueUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="${openLabel} (${this._common("opens_in_new_tab")})"
          >
            <ha-icon icon="mdi:bug-outline" aria-hidden="true"></ha-icon>
            <span>${openLabel}</span>
            <ha-icon
              class="mv-ext-link-icon"
              icon="mdi:open-in-new"
              aria-hidden="true"
            ></ha-icon>
          </a>
          <button
            type="button"
            class="mv-btn-secondary sh-report-issue-copy"
            @click=${() => void this._copyIssueReport(preview, safeIssueUrl)}
          >
            <ha-icon
              icon=${this._issueReportCopied ? "mdi:check" : "mdi:content-copy"}
              aria-hidden="true"
            ></ha-icon>
            <span>${copyLabel}</span>
          </button>
          <button
            type="button"
            class="mv-btn-secondary sh-report-issue-close"
            @click=${() => this._toggleIssueReport()}
          >
            ${this._common("close")}
          </button>
        </div>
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

  private _renderFooter(data: SystemHealthPayload, lang: string): TemplateResult | typeof nothing {
    const deviceConfigEntry = this._renderDeviceConfigEntry(data);
    const safeIssueUrl = normalizeSafeGitHubIssueUrl(data.issue_report_url);
    const quickLinks = this._renderQuickLinks(data, safeIssueUrl);
    const issuePanel = this._renderIssueReportPanel(safeIssueUrl, lang);
    if (deviceConfigEntry === nothing && quickLinks === nothing && issuePanel === nothing) {
      return nothing;
    }
    return html`
      <div class="sh-footer">
        ${deviceConfigEntry}
        ${quickLinks}
        ${issuePanel}
      </div>
    `;
  }

  protected override render(): TemplateResult {
    const lang = this._lang();
    const { data, loading, error } = this._widget;
    const gateway = data?.found ? data.gateway : null;
    if (!data || !gateway) {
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

    const overall = overallSystemHealth(data);
    const overallHealthy = overall === "healthy";
    const text = this._textHelper(lang);
    const serverNowMs = this._serverNow();
    const toggleErrorDetail = (id: string): void => {
      this._toggleErrorDetail(id);
    };

    return html`
      <ha-card lang=${normalizeCardLocale(lang)}>
        ${this._renderHeader(overall, gateway)}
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
              units: data.units,
              showHeader: this._config.show_header !== false,
              serverNowMs,
              expandedErrorDetails: this._expandedErrorDetails,
              text,
              onToggleErrorDetail: toggleErrorDetail,
            })}
          </div>
          <div class="sh-col-units">
            ${
              data.units.length > 0
                ? renderUnitsSection({
                    host: this,
                    data,
                    units: data.units,
                    roomNavigationEnabled: this._config.room_navigation_enabled,
                    serverNowMs,
                    expandedUnits: this._expandedUnits,
                    expandedReadGroups: this._expandedReadGroups,
                    expandedErrorDetails: this._expandedErrorDetails,
                    text,
                    onToggleUnit: (key) => this._toggleUnit(key),
                    onToggleReadGroups: (key) => this._toggleReadGroups(key),
                    onToggleErrorDetail: toggleErrorDetail,
                  })
                : renderEmptyUnitsBlock({
                    host: this,
                    data,
                    settingsPath: this._config.settings_path,
                    text,
                  })
            }
            ${renderSelfTestSection({
              data,
              expanded: this._selfTestExpanded,
              target: this._selfTestTarget,
              confirming: this._selfTestConfirm.is("start_selftest"),
              highWaterSteps: this._selfTestHighWaterSteps,
              submitting: this._selfTestSubmitting,
              error: this._selfTestError,
              text,
              onToggle: () => this._toggleSelfTest(),
              onTargetChange: (next) => {
                this._selfTestTarget = next;
                this._selfTestConfirm.close(false);
              },
              onRequestStart: () => this._openSelfTestConfirm(),
              onConfirmStart: (entryId) => void this._startSelfTest(entryId),
              onCancelConfirm: () => this._cancelSelfTestConfirm(),
              onConfirmKeydown: this._selfTestConfirm.handleKeydown,
              onCancel: (entryId) => void this._cancelSelfTest(entryId),
              onDismissError: () => this._dismissSelfTestError(),
            })}
            ${this._renderCumulativeSection(data)}
          </div>
          ${this._renderFooter(data, lang)}
        </div>
      </ha-card>
    `;
  }
}
