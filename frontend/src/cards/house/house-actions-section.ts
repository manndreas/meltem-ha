/**
 * Stateless whole-house quick-actions toolbar, confirmation bars, custom airflow
 * drawer, and action error box templates for `custom:meltem-house-control-card`.
 */

import { html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import type { ConfirmActionController } from "../../controllers/confirm_action.ts";
import { ROOM_CARD_I18N } from "../../generated/i18n/room.ts";
import type { HouseOverviewPayload } from "../../generated/ws_types.ts";
import { isGermanLang } from "../../shared/format.ts";
import {
  type MenuHeadingOption,
  type MenuItemOption,
  renderActionErrorBox,
  renderAlertRow,
  renderCouplingBracket,
  renderEntityChip,
  renderLiveRegion,
  renderMenuPanel,
} from "../chrome.ts";
import { interpolateTemplate, navigateToLovelacePath, resolveCardLabels } from "../shared.ts";
import {
  type CommonLabels,
  collectIntensiveTargets,
  collectPresetModeTargets,
  computeActiveHousePreset,
  computeHouseIntensiveState,
  computeHouseProgramModeState,
  computeHouseSensorState,
  computeHouseWriteStatus,
  HOUSE_PROGRAM_MODES,
  HOUSE_QUICK_PRESETS,
  type HouseConfirmAction,
  type HouseCrossVentFavorite,
  type HouseCrossVentFavoriteBlockReason,
  type HouseCrossVentFavoriteResolution,
  type HouseLabels,
  type HouseProgramModeId,
  type HouseQuickPresetSpec,
  hasHouseFrostProtectionActive,
  hasIntensiveCapableUnits,
  hasSensorCapableUnits,
  housePresetLabel,
  houseProgramModeLabel,
  resolveHouseAirflowCap,
  resolveHouseCrossVentFavorite,
} from "./house-logic.ts";

export function clampHouseAirflow(value: number, cap: number): number {
  return Math.min(cap, Math.max(0, Math.round(value)));
}

function _formatSignedDelta(delta: number): string {
  const rounded = Math.round(delta);
  return rounded >= 0 ? `+${rounded}` : `\u2212${Math.abs(rounded)}`;
}

function _favoriteBlockBadge(
  reason: HouseCrossVentFavoriteBlockReason | null | undefined,
  lang: string,
): string | null {
  const de = isGermanLang(lang);
  switch (reason) {
    case "frost":
      return de ? "Frostschutz" : "Frost lock";
    case "offline":
    case "gateway_offline":
      return de ? "Offline" : "Offline";
    case "capacity":
      return de ? "Kapazität" : "Capacity";
    case "missing_unit":
      return de ? "Prüfen" : "Check rooms";
    default:
      return null;
  }
}

export function renderHouseActionErrorBox(opts: {
  readonly actionError: string | null;
  readonly hasRetryBatch: boolean;
  readonly retryLabel?: string;
  readonly house: HouseLabels;
  readonly common: CommonLabels;
  readonly baseDisabled: boolean;
  readonly onRetryRemaining: () => void;
  readonly onDismiss: () => void;
}): TemplateResult {
  const {
    actionError,
    hasRetryBatch,
    retryLabel,
    house,
    common,
    baseDisabled,
    onRetryRemaining,
    onDismiss,
  } = opts;
  return renderLiveRegion({
    content: renderActionErrorBox({
      message: actionError,
      actionsClass: "mv-house-error-actions",
      retry: hasRetryBatch
        ? {
            label: retryLabel ?? house.retry_remaining,
            onRetry: onRetryRemaining,
            disabled: baseDisabled,
            extraClass: "mv-house-retry-remaining",
            dataAction: "retry-remaining",
          }
        : null,
      dismissLabel: common.close,
      onDismiss,
      dismissDataAction: "dismiss-error",
    }),
    role: "alert",
    politeness: "assertive",
    extraClass: "mv-house-error-live",
  });
}

export function renderHouseActions(opts: {
  readonly host: HTMLElement;
  readonly data: HouseOverviewPayload;
  readonly cvPath: string | undefined;
  readonly cvFavorites: readonly HouseCrossVentFavorite[];
  readonly cvFavoritesFromBackend: boolean;
  readonly lang: string;
  readonly busy: boolean;
  readonly busyTargetCount: number;
  readonly busyDoneCount: number;
  readonly animPaused: boolean;
  readonly presetMenuOpen: boolean;
  readonly cvMenuOpen: boolean;
  readonly customOpen: boolean;
  readonly customPanel: TemplateResult | typeof nothing;
  readonly allOffConfirmPanel: TemplateResult | typeof nothing;
  readonly intensiveConfirmPanel: TemplateResult | typeof nothing;
  readonly confirm: ConfirmActionController<HouseConfirmAction>;
  readonly house: HouseLabels;
  readonly common: CommonLabels;
  readonly controlsDisabled: boolean;
  readonly baseDisabled: boolean;
  readonly onTogglePresetMenu: () => void;
  readonly onClosePresetMenu: (restoreFocus?: boolean) => void;
  readonly onToggleCvMenu: () => void;
  readonly onCloseCvMenu: (restoreFocus?: boolean) => void;
  readonly onMenuTriggerKeyDown: (ev: KeyboardEvent, menu: "preset" | "cv") => void;
  readonly onApplyPreset: (preset: HouseQuickPresetSpec, title: string) => void;
  readonly onApplySensorMode: () => void;
  readonly onApplyProgramMode: (mode: HouseProgramModeId, title: string) => void;
  readonly onIntensiveClick: () => void;
  readonly onApplyCvFavorite: (
    fav: HouseCrossVentFavorite,
    resolved: HouseCrossVentFavoriteResolution,
  ) => void;
  readonly onBlockedCvFavorite: (
    fav: HouseCrossVentFavorite,
    resolved: HouseCrossVentFavoriteResolution,
  ) => void;
  readonly onToggleCustomSlider: () => void;
  readonly onToggleConfirmAllOff: () => void;
}): TemplateResult {
  const {
    host,
    data,
    cvPath,
    cvFavorites,
    cvFavoritesFromBackend,
    lang,
    busy,
    busyTargetCount,
    busyDoneCount,
    animPaused,
    presetMenuOpen,
    cvMenuOpen,
    customOpen,
    customPanel,
    allOffConfirmPanel,
    intensiveConfirmPanel,
    confirm,
    house,
    common,
    controlsDisabled,
    baseDisabled,
    onTogglePresetMenu,
    onClosePresetMenu,
    onToggleCvMenu,
    onCloseCvMenu,
    onMenuTriggerKeyDown,
    onApplyPreset,
    onApplySensorMode,
    onApplyProgramMode,
    onIntensiveClick,
    onApplyCvFavorite,
    onBlockedCvFavorite,
    onToggleCustomSlider,
    onToggleConfirmAllOff,
  } = opts;

  const activePreset = computeActiveHousePreset(data);
  const anyPresetTargets = collectPresetModeTargets(data);
  const showSensor = hasSensorCapableUnits(data);
  const sensorState = computeHouseSensorState(data);
  const visibleProgramModes = HOUSE_PROGRAM_MODES.map((spec) => ({
    spec,
    label: houseProgramModeLabel(spec.id, common),
    state: computeHouseProgramModeState(data, spec.id),
  })).filter((entry) => entry.state.configuredCapableCount > 0);
  const showIntensive = hasIntensiveCapableUnits(data);
  const intensiveState = computeHouseIntensiveState(data);
  const intensiveStartTargets = collectIntensiveTargets(data, true);
  const intensiveStopTargets = collectIntensiveTargets(data, false);
  const presetsDisabled = baseDisabled || anyPresetTargets.length === 0;
  const sensorDisabled = baseDisabled || sensorState.onlineCapableCount === 0;
  const anyProgramEnabled = visibleProgramModes.some(
    (entry) => !baseDisabled && entry.state.onlineCapableCount > 0,
  );
  const presetTriggerDisabled =
    presetsDisabled && (!showSensor || sensorDisabled) && !anyProgramEnabled;
  const intensiveDisabled =
    baseDisabled ||
    (intensiveState.state === "partial"
      ? intensiveStartTargets.length === 0 && intensiveStopTargets.length === 0
      : intensiveState.allOnlineActive
        ? intensiveStopTargets.length === 0
        : intensiveStartTargets.length === 0);
  const showCrossVentPill =
    data.configured_unit_count >= 2 && (Boolean(cvPath) || cvFavorites.length > 0);
  const writeStatus = computeHouseWriteStatus(data, house);
  const pulseCls = animPaused ? "mv-pending-pulse is-paused" : "mv-pending-pulse";

  const hintParts: string[] = [house.preset_all_hint];
  if (showSensor) {
    hintParts.push(house.preset_sensor_tooltip);
  }
  if (showIntensive) {
    hintParts.push(house.preset_intensive_tooltip);
  }
  const actionsHint = hintParts.join(" ");

  // Compute Mode ▾ trigger label, icon, and active/partial state.
  const totalConfigured = Math.max(data.configured_unit_count, data.units.length);
  const activeAutoModes: Array<{
    readonly label: string;
    readonly icon: string;
    readonly state: typeof sensorState;
  }> = [];
  if (showSensor && sensorState.activeCount > 0) {
    activeAutoModes.push({
      label: common.mode_automatic,
      icon: "mdi:fan-auto",
      state: sensorState,
    });
  }
  for (const entry of visibleProgramModes) {
    if (entry.state.activeCount > 0) {
      activeAutoModes.push({
        label: entry.label,
        icon: entry.spec.icon,
        state: entry.state,
      });
    }
  }

  let presetTriggerLabel = house.preset_menu_label;
  let presetTriggerIcon = "mdi:fan";
  let presetTriggerStateCls = "";
  if (activePreset === "low" || activePreset === "medium" || activePreset === "high") {
    const spec = HOUSE_QUICK_PRESETS.find((p) => p.id === activePreset);
    presetTriggerLabel = housePresetLabel(activePreset, house, common);
    presetTriggerIcon = spec?.icon ?? "mdi:fan";
    presetTriggerStateCls = "is-active";
  } else if (activeAutoModes.length === 1) {
    const activeAuto = activeAutoModes[0];
    presetTriggerIcon = activeAuto.icon;
    if (activeAuto.state.state === "all" && activeAuto.state.allUnitsCapable) {
      presetTriggerLabel = activeAuto.label;
      presetTriggerStateCls = "is-active";
    } else {
      const autoDenom = totalConfigured > 0 ? totalConfigured : activeAuto.state.onlineCapableCount;
      presetTriggerLabel = `${activeAuto.label} (${activeAuto.state.activeCount}/${autoDenom})`;
      presetTriggerStateCls = "is-partial";
    }
  }

  const formatModeMeta = (state: typeof sensorState): string | null =>
    state.activeCount > 0 && (state.state === "partial" || !state.allUnitsCapable)
      ? `${state.activeCount}/${totalConfigured > 0 ? totalConfigured : state.onlineCapableCount}`
      : null;

  const presetMenuItems: Array<MenuItemOption | MenuHeadingOption | "divider"> = [
    { kind: "heading", label: common.quick_mode, className: "mv-house-menu-heading" },
    ...HOUSE_QUICK_PRESETS.map((preset): MenuItemOption => {
      const title = housePresetLabel(preset.id, house, common);
      return {
        label: title,
        icon: preset.icon,
        active: activePreset === preset.id,
        disabled: presetsDisabled,
        role: "menuitemradio",
        onSelect: () => {
          onClosePresetMenu();
          onApplyPreset(preset, title);
        },
      };
    }),
  ];
  if (showSensor || visibleProgramModes.length > 0) {
    presetMenuItems.push("divider", {
      kind: "heading",
      label: common.operation_mode,
      className: "mv-house-menu-heading",
    });
    if (showSensor) {
      presetMenuItems.push({
        label: common.mode_automatic,
        icon: "mdi:fan-auto",
        meta: formatModeMeta(sensorState),
        active: activeAutoModes.length === 1 && sensorState.state === "all",
        disabled: sensorDisabled,
        role: "menuitemradio",
        onSelect: () => {
          onClosePresetMenu();
          onApplySensorMode();
        },
      });
    }
    for (const entry of visibleProgramModes) {
      presetMenuItems.push({
        label: entry.label,
        icon: entry.spec.icon,
        meta: formatModeMeta(entry.state),
        active: activeAutoModes.length === 1 && entry.state.state === "all",
        disabled: baseDisabled || entry.state.onlineCapableCount === 0,
        role: "menuitemradio",
        onSelect: () => {
          onClosePresetMenu();
          onApplyProgramMode(entry.spec.id, entry.label);
        },
      });
    }
  }

  // Intensive inline label with partial count e.g. `Intensive (1/6)`.
  const intensiveDenom = Math.max(
    intensiveState.onlineCapableCount,
    intensiveState.configuredCapableCount,
  );
  const intensiveLabel =
    intensiveState.state === "partial"
      ? `${common.intensive} (${intensiveState.activeCount}/${intensiveDenom})`
      : common.intensive;
  const intensiveStateCls =
    intensiveState.state === "all"
      ? "is-active"
      : intensiveState.state === "partial"
        ? "is-partial"
        : "";

  // Cross-ventilation menu items when >= 1 saved favorite exists.
  const cvMenuItems: Array<MenuItemOption | "divider"> = cvFavorites.map((fav) => {
    const resolved = resolveHouseCrossVentFavorite(fav, data);
    const baseMeta = `${fav.supply_units.length}→${fav.extract_units.length} · ${fav.airflow}\u00a0${common.m3h_unit}`;
    const blockBadge = resolved.canInvoke ? null : _favoriteBlockBadge(resolved.blockReason, lang);
    const metaParts = [baseMeta];
    if (!fav.balance_airflow) metaParts.push(house.cross_vent_unbalanced_badge);
    if (blockBadge) metaParts.push(blockBadge);
    const meta = metaParts.join(" · ");
    const canRunDirect = resolved.canInvoke && !baseDisabled;
    const canFallbackStudio = Boolean(cvPath);
    const extraClasses = [
      !fav.balance_airflow ? "mv-house-fav-unbalanced" : "",
      !resolved.canInvoke ? "mv-house-fav-blocked" : "",
    ]
      .filter(Boolean)
      .join(" ");
    return {
      label: fav.name,
      icon: resolved.canInvoke
        ? "mdi:star-outline"
        : resolved.blockReason === "frost"
          ? "mdi:snowflake-alert"
          : "mdi:alert-circle-outline",
      meta,
      extraClass: extraClasses || undefined,
      disabled: busy || (!canRunDirect && !canFallbackStudio),
      role: "menuitem",
      onSelect: () => {
        onCloseCvMenu();
        if (canRunDirect) {
          onApplyCvFavorite(fav, resolved);
        } else {
          onBlockedCvFavorite(fav, resolved);
        }
      },
    };
  });
  if (cvPath) {
    cvMenuItems.push("divider", {
      label: house.cross_vent_open_studio_menu,
      icon: "mdi:swap-horizontal-bold",
      role: "menuitem",
      onSelect: () => {
        onCloseCvMenu();
        navigateToLovelacePath(cvPath, { host });
      },
    });
  }

  const busyLabel =
    busyDoneCount > 0 && busyTargetCount > 1
      ? interpolateTemplate(house.batch_progress, {
          done: busyDoneCount,
          total: busyTargetCount,
        })
      : interpolateTemplate(busyTargetCount === 1 ? house.applying_one : house.applying, {
          count: busyTargetCount,
        });

  return html`
    <div class="mv-actions-block">
      <div class="mv-actions-head">
        <div class="mv-actions-head-left">
          <span>${house.quick_actions}</span>
          <mv-tooltip .text=${actionsHint} .label=${house.quick_actions}></mv-tooltip>
          <span class="mv-house-status-live" role="status" aria-live="polite" aria-atomic="true">
            ${
              busy
                ? renderEntityChip(host, {
                    icon: "mdi:progress-clock",
                    label: html`<span class="mv-chip-truncate">${busyLabel}</span>`,
                    tone: "info",
                    compact: true,
                    extraClass: pulseCls,
                  })
                : writeStatus
                  ? renderEntityChip(host, {
                      icon: writeStatus.icon,
                      label: html`<span class="mv-chip-truncate">${writeStatus.label}</span>`,
                      tone: writeStatus.tone,
                      compact: true,
                      extraClass: writeStatus.kind === "pending" ? pulseCls : undefined,
                      tooltip: { text: writeStatus.tooltip, label: writeStatus.label },
                    })
                  : nothing
            }
          </span>
        </div>
      </div>

      <div class="mv-presets-row" aria-busy=${busy ? "true" : nothing}>
        <div class="mv-menu-anchor" data-menu="preset">
          <button
            type="button"
            class="mv-btn-secondary mv-preset-btn mv-preset-menu-trigger ${presetTriggerStateCls} ${presetMenuOpen ? "is-active" : ""}"
            aria-haspopup="menu"
            aria-expanded=${presetMenuOpen ? "true" : "false"}
            ?disabled=${presetTriggerDisabled}
            @click=${onTogglePresetMenu}
            @keydown=${(ev: KeyboardEvent) => onMenuTriggerKeyDown(ev, "preset")}
          >
            <ha-icon icon=${presetTriggerIcon} aria-hidden="true"></ha-icon>
            <span>${presetTriggerLabel}</span>
            <ha-icon
              class="mv-house-chevron ${presetMenuOpen ? "is-open" : ""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </button>
          ${renderMenuPanel({
            open: presetMenuOpen,
            items: presetMenuItems,
            ariaLabel: house.preset_menu_label,
            align: "start",
            extraClass: "mv-house-mode-menu",
            onClose: () => onClosePresetMenu(true),
            restoreFocusTo: host.shadowRoot?.querySelector<HTMLElement>(".mv-preset-menu-trigger"),
          })}
        </div>

        ${
          showIntensive
            ? html`
                <div class="mv-menu-anchor mv-confirm-anchor" data-menu="confirm-intensive">
                  <button
                    type="button"
                    class="mv-btn-secondary mv-preset-btn mv-preset-intensive ${intensiveStateCls}"
                    aria-pressed=${
                      intensiveState.state === "partial"
                        ? nothing
                        : intensiveState.state === "all"
                          ? "true"
                          : "false"
                    }
                    aria-expanded=${
                      intensiveState.state === "partial"
                        ? confirm.is("intensive_partial")
                          ? "true"
                          : "false"
                        : nothing
                    }
                    aria-controls=${
                      intensiveState.state === "partial" && confirm.is("intensive_partial")
                        ? "mv-house-intensive-confirm-bar"
                        : nothing
                    }
                    ?disabled=${intensiveDisabled}
                    @click=${onIntensiveClick}
                  >
                    <ha-icon icon="mdi:fan-plus" aria-hidden="true"></ha-icon>
                    <span>${intensiveLabel}</span>
                  </button>
                  ${intensiveConfirmPanel}
                </div>
              `
            : nothing
        }

        ${
          showCrossVentPill
            ? cvFavorites.length > 0
              ? html`
                  <div class="mv-menu-anchor" data-menu="cv">
                    <button
                      type="button"
                      class="mv-btn-secondary mv-preset-btn mv-preset-cv ${data.active_cross_ventilation.active || cvMenuOpen ? "is-active" : ""}"
                      aria-haspopup="menu"
                      aria-expanded=${cvMenuOpen ? "true" : "false"}
                      ?disabled=${busy}
                      @click=${onToggleCvMenu}
                      @keydown=${(ev: KeyboardEvent) => onMenuTriggerKeyDown(ev, "cv")}
                    >
                      <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
                      <span>${house.cross_vent_studio_btn}</span>
                      <ha-icon
                        class="mv-house-chevron ${cvMenuOpen ? "is-open" : ""}"
                        icon="mdi:chevron-down"
                        aria-hidden="true"
                      ></ha-icon>
                    </button>
                    ${renderMenuPanel({
                      open: cvMenuOpen,
                      items: cvMenuItems,
                      ariaLabel: house.cross_vent_favorites_heading,
                      align: "start",
                      extraClass: "mv-house-fav-menu",
                      footer: cvFavoritesFromBackend
                        ? undefined
                        : html`<span>${house.cross_vent_browser_local}</span>`,
                      onClose: () => onCloseCvMenu(true),
                      restoreFocusTo: host.shadowRoot?.querySelector<HTMLElement>(".mv-preset-cv"),
                    })}
                  </div>
                `
              : html`
                  <button
                    type="button"
                    class="mv-btn-secondary mv-preset-btn mv-preset-cv ${data.active_cross_ventilation.active ? "is-active" : ""}"
                    @click=${() => {
                      if (cvPath) navigateToLovelacePath(cvPath, { host });
                    }}
                  >
                    <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
                    <span>${house.cross_vent_studio_btn}</span>
                    <ha-icon
                      class="mv-house-chevron"
                      icon="mdi:chevron-right"
                      aria-hidden="true"
                    ></ha-icon>
                  </button>
                `
            : nothing
        }

        <div class="mv-menu-anchor mv-custom-anchor" data-menu="custom">
          <button
            type="button"
            class="mv-btn-secondary mv-preset-btn mv-preset-custom ${customOpen ? "is-active" : ""}"
            aria-expanded=${customOpen ? "true" : "false"}
            aria-controls=${customOpen ? "mv-house-custom-panel" : nothing}
            ?disabled=${controlsDisabled}
            @click=${onToggleCustomSlider}
          >
            <ha-icon icon="mdi:tune-variant" aria-hidden="true"></ha-icon>
            <span>${house.preset_custom}</span>
            <ha-icon
              class="mv-house-chevron ${customOpen ? "is-open" : ""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </button>
          ${customPanel}
        </div>

        <div class="mv-menu-anchor mv-confirm-anchor is-end" data-menu="confirm-off">
          <button
            type="button"
            class="mv-btn-secondary mv-preset-btn mv-preset-off ${confirm.is("all_off") ? "is-confirming" : ""} ${activePreset === "off" ? "is-active" : ""}"
            aria-expanded=${confirm.is("all_off") ? "true" : "false"}
            aria-controls=${confirm.is("all_off") ? "mv-house-confirm-bar" : nothing}
            ?disabled=${controlsDisabled}
            @click=${onToggleConfirmAllOff}
          >
            <ha-icon icon="mdi:power" aria-hidden="true"></ha-icon>
            <span>${housePresetLabel("off", house, common)}</span>
          </button>
          ${allOffConfirmPanel}
        </div>
      </div>
    </div>
  `;
}

export function renderHouseCustomPanel(opts: {
  readonly data: HouseOverviewPayload;
  readonly customOpen: boolean;
  readonly customCoupled: boolean;
  readonly customSupply: number;
  readonly customExtract: number;
  readonly customSupplyPreview: number | null;
  readonly customExtractPreview: number | null;
  readonly busy: boolean;
  readonly house: HouseLabels;
  readonly common: CommonLabels;
  readonly lang: string;
  readonly controlsDisabled: boolean;
  readonly onToggleCustomCoupled: (cap: number) => void;
  readonly onCustomPreview: (
    stream: "supply" | "extract",
    ev: CustomEvent<{ value?: unknown }>,
  ) => void;
  readonly onCustomCommit: (
    stream: "supply" | "extract",
    ev: CustomEvent<{ value?: unknown }>,
  ) => void;
  readonly onCustomCancel: (stream: "supply" | "extract") => void;
  readonly onCancelCustomPanel: () => void;
  readonly onApplyCustom: (supply: number, extract: number) => void;
}): TemplateResult | typeof nothing {
  const {
    data,
    customOpen,
    customCoupled,
    customSupply,
    customExtract,
    customSupplyPreview,
    customExtractPreview,
    busy,
    house,
    common,
    lang,
    controlsDisabled,
    onToggleCustomCoupled,
    onCustomPreview,
    onCustomCommit,
    onCustomCancel,
    onCancelCustomPanel,
    onApplyCustom,
  } = opts;
  if (!customOpen) return nothing;
  const roomLabels = resolveCardLabels(ROOM_CARD_I18N, lang);
  const cap = resolveHouseAirflowCap(data);
  const frostSplitLocked = hasHouseFrostProtectionActive(data);
  const effectiveCoupled = customCoupled || frostSplitLocked;
  const committedSupply = clampHouseAirflow(customSupply, cap);
  const committedExtract = clampHouseAirflow(effectiveCoupled ? customSupply : customExtract, cap);
  const displaySupply = clampHouseAirflow(customSupplyPreview ?? committedSupply, cap);
  const displayExtract = clampHouseAirflow(
    effectiveCoupled
      ? (customSupplyPreview ?? committedSupply)
      : (customExtractPreview ?? committedExtract),
    cap,
  );
  const isZeroCustom = displaySupply === 0 && displayExtract === 0;
  const isCustomImbalanced = displaySupply !== displayExtract;
  const customApplyValue =
    displaySupply === displayExtract ? displaySupply : `${displaySupply}/${displayExtract}`;

  return html`
    <div
      id="mv-house-custom-panel"
      class="mv-custom-panel"
      role="region"
      aria-label=${house.custom_panel_label}
    >
      <div class="mv-custom-head">
        <span class="mv-custom-link-status">
          ${common.airflow} · ${effectiveCoupled ? roomLabels.coupled_label : roomLabels.uncoupled_label}
        </span>
        <span class="mv-custom-headline">
          ${
            displaySupply === displayExtract
              ? html`<span class="mv-custom-hero-val">${displaySupply}</span><span class="mv-custom-hero-unit">${common.m3h_unit}</span>`
              : html`<span class="mv-sr-only">${`${common.supply} ${displaySupply} ${common.m3h_unit}, ${common.extract} ${displayExtract} ${common.m3h_unit}`}</span><bdi dir="ltr" class="mv-custom-split-nums" aria-hidden="true"><span class="mv-custom-split-val">${displaySupply}<span class="mv-custom-arrow is-supply">↑</span></span><span class="mv-custom-hero-sep">/</span><span class="mv-custom-split-val">${displayExtract}<span class="mv-custom-arrow is-extract">↓</span></span></bdi><span class="mv-custom-hero-unit" aria-hidden="true">${common.m3h_unit}</span>`
          }
        </span>
      </div>

      ${renderLiveRegion({
        role: "alert",
        politeness: "assertive",
        extraClass: "mv-custom-warn-live",
        content: frostSplitLocked
          ? renderAlertRow({
              severity: "info",
              icon: "mdi:snowflake-alert",
              title: roomLabels.frost_split_blocked,
            })
          : isCustomImbalanced
            ? renderAlertRow({
                severity: "warning",
                icon: "mdi:alert-outline",
                title: interpolateTemplate(house.custom_imbalance_warning, {
                  delta: _formatSignedDelta(displaySupply - displayExtract),
                }),
              })
            : nothing,
      })}

      <div class="mv-custom-sliders">
        ${renderCouplingBracket({
          linked: effectiveCoupled,
          disabled: controlsDisabled,
          locked: frostSplitLocked,
          ariaLabel: roomLabels.link_toggle_aria,
          title: frostSplitLocked
            ? roomLabels.frost_split_blocked
            : `${effectiveCoupled ? roomLabels.coupled_label : roomLabels.uncoupled_label} — ${roomLabels.link_toggle_aria}`,
          extraClass: "mv-custom-bracket",
          onClick: () => onToggleCustomCoupled(cap),
        })}
        <div class="mv-custom-slider-rows">
          <div class="mv-custom-slider-row">
            <span class="mv-custom-slider-label is-supply">
              <ha-icon icon="mdi:home-import-outline" aria-hidden="true"></ha-icon>
              <span>${common.supply}</span>
            </span>
            <mv-airflow-slider
              data-stream="supply"
              .value=${live(displaySupply)}
              .min=${0}
              .max=${cap}
              .tone=${"supply"}
              .disabled=${controlsDisabled}
              .label=${common.supply}
              .unitLabel=${common.m3h_unit}
              @airflow-preview=${(ev: CustomEvent<{ value?: unknown }>) =>
                onCustomPreview("supply", ev)}
              @airflow-commit=${(ev: CustomEvent<{ value?: unknown }>) =>
                onCustomCommit("supply", ev)}
              @airflow-cancel=${() => onCustomCancel("supply")}
            ></mv-airflow-slider>
          </div>
          <div class="mv-custom-slider-row">
            <span class="mv-custom-slider-label is-extract">
              <ha-icon icon="mdi:home-export-outline" aria-hidden="true"></ha-icon>
              <span>${common.extract}</span>
            </span>
            <mv-airflow-slider
              data-stream="extract"
              .value=${live(displayExtract)}
              .min=${0}
              .max=${cap}
              .tone=${"extract"}
              .disabled=${controlsDisabled}
              .label=${common.extract}
              .unitLabel=${common.m3h_unit}
              @airflow-preview=${(ev: CustomEvent<{ value?: unknown }>) =>
                onCustomPreview("extract", ev)}
              @airflow-commit=${(ev: CustomEvent<{ value?: unknown }>) =>
                onCustomCommit("extract", ev)}
              @airflow-cancel=${() => onCustomCancel("extract")}
            ></mv-airflow-slider>
          </div>
        </div>
      </div>

      <div class="mv-custom-foot">
        ${
          isZeroCustom
            ? html`<span class="mv-custom-guard-hint">${house.custom_use_all_off}</span>`
            : nothing
        }
        <div class="mv-custom-actions">
          <button
            type="button"
            class="mv-btn-secondary"
            ?disabled=${busy}
            @click=${onCancelCustomPanel}
          >
            ${common.cancel}
          </button>
          <button
            type="button"
            class="mv-btn-tonal"
            ?disabled=${controlsDisabled || isZeroCustom || (frostSplitLocked && isCustomImbalanced)}
            aria-busy=${busy ? "true" : nothing}
            @click=${() => onApplyCustom(displaySupply, displayExtract)}
          >
            <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
            <span>
              ${interpolateTemplate(house.custom_apply, { value: customApplyValue })}
            </span>
          </button>
        </div>
      </div>
    </div>
  `;
}

export function renderHouseAllOffConfirm(opts: {
  readonly data: HouseOverviewPayload;
  readonly confirm: ConfirmActionController<HouseConfirmAction>;
  readonly house: HouseLabels;
  readonly common: CommonLabels;
  readonly controlsDisabled: boolean;
  readonly airflowTargetCount: number;
  readonly onConfirmAllOff: () => void;
}): TemplateResult | typeof nothing {
  const { data, confirm, house, common, controlsDisabled, airflowTargetCount, onConfirmAllOff } =
    opts;
  if (!confirm.is("all_off")) return nothing;
  const confirmText =
    airflowTargetCount < data.configured_unit_count
      ? interpolateTemplate(house.confirm_all_off_partial, {
          count: airflowTargetCount,
          total: data.configured_unit_count,
        })
      : interpolateTemplate(house.confirm_all_off, { count: airflowTargetCount });

  return html`
    <div
      id="mv-house-confirm-bar"
      class="mv-confirm-bar is-warn mv-house-confirm-popout"
      role="region"
      aria-label=${house.confirm_all_off_label}
      @keydown=${confirm.handleKeydown}
    >
      <span>${confirmText}</span>
      <div class="mv-confirm-actions">
        <button
          type="button"
          class="mv-btn-secondary mv-confirm-cancel"
          @click=${confirm.cancel}
        >
          ${common.cancel}
        </button>
        <button
          type="button"
          class="mv-btn-secondary is-danger"
          ?disabled=${controlsDisabled}
          @click=${onConfirmAllOff}
        >
          ${house.confirm_all_off_btn}
        </button>
      </div>
    </div>
  `;
}

export function renderHouseIntensiveConfirm(opts: {
  readonly data: HouseOverviewPayload;
  readonly confirm: ConfirmActionController<HouseConfirmAction>;
  readonly house: HouseLabels;
  readonly common: CommonLabels;
  readonly baseDisabled: boolean;
  readonly onToggleIntensive: (turnOff: boolean) => void;
}): TemplateResult | typeof nothing {
  const { data, confirm, house, common, baseDisabled, onToggleIntensive } = opts;
  if (!confirm.is("intensive_partial")) return nothing;
  const intensiveState = computeHouseIntensiveState(data);
  if (intensiveState.state !== "partial") return nothing;
  const intensiveStartTargets = collectIntensiveTargets(data, true);
  const intensiveStopTargets = collectIntensiveTargets(data, false);
  const intensiveDenom = Math.max(
    intensiveState.onlineCapableCount,
    intensiveState.configuredCapableCount,
  );
  const intensiveConfirmTitle = interpolateTemplate(house.intensive_partial_title, {
    active: intensiveState.activeCount,
    total: intensiveDenom,
  });

  return html`
    <div
      id="mv-house-intensive-confirm-bar"
      class="mv-confirm-bar is-warn mv-house-confirm-popout"
      role="region"
      aria-label=${intensiveConfirmTitle}
      @keydown=${confirm.handleKeydown}
    >
      <span>${intensiveConfirmTitle}</span>
      <div class="mv-confirm-actions">
        <button
          type="button"
          class="mv-btn-secondary mv-confirm-cancel"
          @click=${confirm.cancel}
        >
          ${common.cancel}
        </button>
        ${
          intensiveStopTargets.length > 0
            ? html`
                <button
                  type="button"
                  class="mv-btn-secondary"
                  data-action="intensive-stop-active"
                  ?disabled=${baseDisabled}
                  @click=${() => onToggleIntensive(true)}
                >
                  ${interpolateTemplate(house.intensive_stop_active, {
                    count: intensiveStopTargets.length,
                  })}
                </button>
              `
            : nothing
        }
        ${
          intensiveStartTargets.length > 0
            ? html`
                <button
                  type="button"
                  class="mv-btn-tonal"
                  data-action="intensive-start-remaining"
                  ?disabled=${baseDisabled}
                  @click=${() => onToggleIntensive(false)}
                >
                  ${interpolateTemplate(house.intensive_start_remaining, {
                    count: intensiveStartTargets.length,
                  })}
                </button>
              `
            : nothing
        }
      </div>
    </div>
  `;
}
