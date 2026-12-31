/**
 * Stateless DIN 1946-6 ventilation concept & diagnostics section template
 * for `custom:meltem-house-control-card`.
 */

import { html, nothing, type TemplateResult } from "lit";

import type { ConfirmActionController } from "../../controllers/confirm_action.ts";
import type { HouseOverviewPayload } from "../../generated/ws_types.ts";
import { formatDashSep, isFiniteNumber } from "../../shared/format.ts";
import { renderAlertRow, renderEntityChip } from "../chrome.ts";
import {
  canNavigateRoom,
  dispatchMoreInfo,
  interpolateTemplate,
  navigateToLovelacePath,
} from "../shared.ts";
import {
  buildDinTargetStages,
  type CommonLabels,
  collectRoomAirChangeRates,
  computeDinCoverage,
  type DinStageApplyPlan,
  type DinStageKey,
  type DinTargetStage,
  dinLevelIcon,
  dinLevelLabel,
  dinLevelTone,
  dinStageConfirmAction,
  dinStageSegmentFills,
  formatDinHouseAirChange,
  formatDinSourceLabel,
  formatDinTargetRatio,
  formatDinUnderVentBanner,
  type HouseConfirmAction,
  type HouseLabels,
  planDinStageAirflow,
  resolveDinEntityId,
  roomAirChangeBandIcon,
  roomAirChangeBandLabel,
} from "./house-logic.ts";

const _DIN_STAGE_INDEX: Readonly<Record<DinStageKey, 0 | 1 | 2 | 3>> = {
  fl: 0,
  rl: 1,
  nl: 2,
  il: 3,
};

function _formatDinStageConfirmText(
  stage: DinTargetStage,
  plan: DinStageApplyPlan,
  house: HouseLabels,
): string {
  const template = plan.reachesTarget
    ? plan.partial
      ? house.din_stage_confirm_partial
      : house.din_stage_confirm_all
    : plan.partial
      ? house.din_stage_confirm_capped_partial
      : house.din_stage_confirm_capped;
  return interpolateTemplate(template, {
    count: plan.targetCount,
    total: plan.configuredCount,
    per_unit: plan.perUnitM3h,
    total_flow: plan.totalM3h,
    target: stage.formattedAirflow,
  });
}

export function renderHouseVentilationConcept(opts: {
  readonly host: HTMLElement;
  readonly data: HouseOverviewPayload;
  readonly allowRoomNav: boolean;
  readonly dinExpanded: boolean;
  readonly confirm: ConfirmActionController<HouseConfirmAction>;
  readonly controlsDisabled: boolean;
  readonly busy: boolean;
  readonly lang: string;
  readonly house: HouseLabels;
  readonly common: CommonLabels;
  readonly onToggleDinExpanded: (open: boolean) => void;
  readonly onSelectDinStage: (stageKey: DinStageKey) => void;
  readonly onConfirmDinStage: (stage: DinTargetStage, plan: DinStageApplyPlan) => void;
}): TemplateResult | typeof nothing {
  const {
    host,
    data,
    allowRoomNav,
    dinExpanded,
    confirm,
    controlsDisabled,
    busy,
    lang,
    house,
    common,
    onToggleDinExpanded,
    onSelectDinStage,
    onConfirmDinStage,
  } = opts;
  const concept = data.ventilation_concept;
  if (!concept) return nothing;

  const levelTone = dinLevelTone(concept.level_reached);
  const levelLabel = dinLevelLabel(concept.level_reached, house, common);
  const levelIcon = dinLevelIcon(concept.level_reached);
  const coverage = computeDinCoverage(concept, house, lang);
  const stages = buildDinTargetStages(concept, house, common, lang);
  const segmentFills = dinStageSegmentFills(concept);
  const targetRatioLabel = formatDinTargetRatio(concept, house, common, lang);
  const sourceLabel = formatDinSourceLabel(concept, house, lang);
  const underVentBanner = formatDinUnderVentBanner(concept, house, lang);
  const hasTopUnderVentAlert = data.alerts.some((a) => a.code === "din_under_ventilation");
  const roomAchItems = collectRoomAirChangeRates(data.units, lang);
  const houseAchSummary = formatDinHouseAirChange(concept, house, lang);
  const entityId = resolveDinEntityId(concept);
  const hasCurrentFlow = isFiniteNumber(concept.current_airflow_m3h);

  const levelChipToneCls =
    concept.level_reached === null
      ? "is-muted tone-neutral"
      : levelTone === "neutral"
        ? "tone-neutral"
        : `is-${levelTone}`;

  const showSegBar = hasCurrentFlow && stages.length > 0;
  const displayedFills = stages.map((stage) => segmentFills[_DIN_STAGE_INDEX[stage.key]]);
  const stageProgressNow =
    displayedFills.length > 0
      ? Math.round(displayedFills.reduce((sum, v) => sum + v, 0) / displayedFills.length)
      : 0;
  const progressAriaLabel = interpolateTemplate(house.din_stage_progress_aria, {
    level: levelLabel,
  });
  const stageColsStyle = stages.length !== 4 ? `--hc-din-seg-cols:${stages.length}` : nothing;

  const houseAchTooltip =
    houseAchSummary?.tooltip != null
      ? roomAchItems.length > 0
        ? `${houseAchSummary.tooltip} ${house.din_ach_guide_tooltip}`
        : houseAchSummary.tooltip
      : null;
  const showStandaloneAchGuide = roomAchItems.length > 0 && houseAchTooltip === null;

  return html`
    <details
      class="hc-din-disclosure"
      ?open=${dinExpanded}
      @toggle=${(ev: Event) => {
        const el = ev.currentTarget as HTMLDetailsElement | null;
        if (el) onToggleDinExpanded(el.open);
      }}
    >
      <summary class="hc-din-summary">
        <span class="hc-din-summary-start">
          <ha-icon
            class="hc-din-title-icon"
            icon="mdi:home-analytics"
            aria-hidden="true"
          ></ha-icon>
          <span class="hc-din-title">${house.din_section_title}</span>
        </span>
        <span class="hc-din-summary-end">
          <span class="mv-chip is-compact hc-din-level-badge ${levelChipToneCls}">
            <ha-icon icon=${levelIcon} aria-hidden="true"></ha-icon>
            <span>${levelLabel}</span>
          </span>
          ${
            coverage.label !== null
              ? html`<span class="hc-din-summary-cov">${coverage.label}</span>`
              : nothing
          }
        </span>
      </summary>

      <div class="hc-din-body">
        ${
          underVentBanner !== null
            ? hasTopUnderVentAlert
              ? html`
                  <div class="hc-din-under-vent-note">
                    <ha-icon icon="mdi:clock-alert-outline" aria-hidden="true"></ha-icon>
                    <span>${underVentBanner}</span>
                  </div>
                `
              : renderAlertRow({
                  severity: "warning",
                  icon: "mdi:alert-outline",
                  title: underVentBanner,
                })
            : nothing
        }

        ${
          !hasCurrentFlow
            ? html`
                <div class="hc-din-waiting">
                  <ha-icon icon="mdi:clock-outline" aria-hidden="true"></ha-icon>
                  <span>${house.din_waiting_totals}</span>
                </div>
              `
            : nothing
        }

        ${
          targetRatioLabel !== null || entityId !== null || showSegBar
            ? html`
                <div class="hc-din-progress-block">
                  ${
                    targetRatioLabel !== null || entityId !== null
                      ? html`
                          <div class="hc-din-progress-head">
                            ${
                              targetRatioLabel !== null
                                ? html`<span class="hc-din-current-flow">${targetRatioLabel}</span>`
                                : nothing
                            }
                            ${
                              entityId !== null
                                ? html`
                                    <button
                                      type="button"
                                      class="hc-din-details-btn"
                                      title=${common.open_details}
                                      aria-label=${`${house.din_details_btn}${formatDashSep(lang)}${house.din_section_title}`}
                                      @click=${() => dispatchMoreInfo(host, entityId)}
                                    >
                                      <span>${house.din_details_btn}</span>
                                      <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                                    </button>
                                  `
                                : nothing
                            }
                          </div>
                        `
                      : nothing
                  }
                  ${
                    showSegBar
                      ? html`
                          <div
                            class="hc-din-seg-track"
                            role="progressbar"
                            aria-label=${progressAriaLabel}
                            aria-valuemin="0"
                            aria-valuemax="100"
                            aria-valuenow=${stageProgressNow}
                            style=${stageColsStyle}
                          >
                            ${stages.map((stage) => {
                              const fill = segmentFills[_DIN_STAGE_INDEX[stage.key]];
                              return html`
                                <span class="hc-din-seg" data-stage=${stage.key}>
                                  <span
                                    class="hc-din-seg-fill tone-${levelTone}"
                                    style=${`inline-size: ${fill}%;`}
                                  ></span>
                                </span>
                              `;
                            })}
                          </div>
                        `
                      : nothing
                  }
                </div>
              `
            : nothing
        }

        ${
          stages.length > 0
            ? html`
                <div
                  class="hc-din-stages"
                  role="group"
                  aria-label=${house.din_stages_group_label}
                  style=${stageColsStyle}
                >
                  ${stages.map((stage) => {
                    const plan = planDinStageAirflow(data, stage.airflowM3h);
                    const confirmAction = dinStageConfirmAction(stage.key);
                    const isConfirming = confirm.is(confirmAction) && plan !== null;
                    const stageDisabled = controlsDisabled || plan === null;
                    const stageStateCls = stage.isCurrent
                      ? `is-current tone-${levelTone}`
                      : stage.isReached
                        ? `is-reached tone-${levelTone}`
                        : "";
                    const confirmTitle = interpolateTemplate(house.din_stage_apply_label, {
                      stage: stage.label,
                    });

                    return html`
                      <div class="hc-din-stage-anchor" data-stage=${stage.key}>
                        <button
                          type="button"
                          class="hc-din-stage ${stageStateCls} ${isConfirming ? "is-confirming" : ""}"
                          aria-current=${stage.isCurrent ? "step" : nothing}
                          aria-expanded=${isConfirming ? "true" : "false"}
                          aria-controls=${isConfirming ? "mv-house-din-confirm-bar" : nothing}
                          data-stage=${stage.key}
                          ?disabled=${stageDisabled}
                          @click=${() => onSelectDinStage(stage.key)}
                        >
                          <span class="hc-din-stage-head">
                            <span class="hc-din-stage-title">
                              <span class="hc-din-stage-code">${stage.code}</span>
                              <span class="hc-din-stage-sep" aria-hidden="true">·</span>
                              <span class="hc-din-stage-name">${stage.label}</span>
                            </span>
                            <span class="hc-din-stage-metric">
                              <span class="hc-din-stage-val">${stage.formattedAirflow}</span>
                              ${
                                stage.isCurrent
                                  ? html`
                                      <ha-icon
                                        class="hc-din-stage-check"
                                        icon="mdi:check-circle"
                                        aria-hidden="true"
                                      ></ha-icon>
                                    `
                                  : stage.isReached
                                    ? html`
                                        <ha-icon
                                          class="hc-din-stage-check"
                                          icon="mdi:check"
                                          aria-hidden="true"
                                        ></ha-icon>
                                        <span class="mv-sr-only"> (${house.din_stage_reached_sr})</span>
                                      `
                                    : nothing
                              }
                            </span>
                          </span>
                          <span class="hc-din-stage-desc">${stage.description}</span>
                        </button>

                        ${
                          isConfirming && plan !== null
                            ? html`
                                <div
                                  id="mv-house-din-confirm-bar"
                                  class="mv-confirm-bar ${plan.reachesTarget ? "" : "is-warn"} mv-house-confirm-popout hc-din-confirm-popout"
                                  role="region"
                                  aria-label=${confirmTitle}
                                  @keydown=${confirm.handleKeydown}
                                >
                                  <div class="hc-din-confirm-copy">
                                    <span class="hc-din-confirm-title">${confirmTitle}</span>
                                    <span class="hc-din-confirm-text">
                                      ${_formatDinStageConfirmText(stage, plan, house)}
                                    </span>
                                  </div>
                                  <div class="mv-confirm-actions">
                                    <button
                                      type="button"
                                      class="mv-btn-secondary mv-confirm-cancel"
                                      ?disabled=${busy}
                                      @click=${confirm.cancel}
                                    >
                                      ${common.cancel}
                                    </button>
                                    <button
                                      type="button"
                                      class="mv-btn-tonal hc-din-confirm-apply"
                                      ?disabled=${controlsDisabled || busy}
                                      @click=${() => onConfirmDinStage(stage, plan)}
                                    >
                                      <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
                                      <span>
                                        ${interpolateTemplate(house.din_stage_confirm_btn, {
                                          per_unit: plan.perUnitM3h,
                                        })}
                                      </span>
                                    </button>
                                  </div>
                                </div>
                              `
                            : nothing
                        }
                      </div>
                    `;
                  })}
                </div>
              `
            : nothing
        }

        ${
          roomAchItems.length > 0 || houseAchSummary !== null
            ? html`
                <div class="hc-din-ach-block">
                  <div class="hc-din-ach-head">
                    <span class="hc-din-ach-heading-wrap">
                      <span class="hc-din-ach-heading">${house.din_room_ach_heading}</span>
                      ${
                        showStandaloneAchGuide
                          ? html`
                              <mv-tooltip
                                .text=${house.din_ach_guide_tooltip}
                                .label=${house.din_room_ach_heading}
                              ></mv-tooltip>
                            `
                          : nothing
                      }
                    </span>
                    ${
                      houseAchSummary !== null
                        ? html`
                            <span class="hc-din-house-ach">
                              <span
                                class="hc-din-house-ach-text"
                                title=${houseAchTooltip ?? nothing}
                              >
                                ${houseAchSummary.label}
                              </span>
                              ${
                                houseAchTooltip !== null
                                  ? html`
                                      <mv-tooltip
                                        .text=${houseAchTooltip}
                                        .label=${houseAchSummary.label}
                                      ></mv-tooltip>
                                    `
                                  : nothing
                              }
                            </span>
                          `
                        : nothing
                    }
                  </div>
                  ${
                    roomAchItems.length > 0
                      ? html`
                          <div class="hc-din-ach-chips">
                            ${roomAchItems.map((room) => {
                              const canNav = canNavigateRoom(room.navigationPath, allowRoomNav);
                              const achEntityId = canNav ? undefined : (room.entityId ?? undefined);
                              const isInteractive = canNav || Boolean(achEntityId);
                              const bandLabel = roomAirChangeBandLabel(room.band, house);
                              const chipTitle = `${room.label}${formatDashSep(lang)}${bandLabel}`;
                              const bandCls = `hc-din-ach-chip ach-${room.band}`;
                              return renderEntityChip(host, {
                                icon: roomAirChangeBandIcon(room.band),
                                label: html`<span>${room.label}</span><span class="mv-sr-only"> (${bandLabel})</span>`,
                                title: chipTitle,
                                compact: true,
                                extraClass: isInteractive ? bandCls : `${bandCls} is-static`,
                                onClick: canNav
                                  ? () => navigateToLovelacePath(room.navigationPath, { host })
                                  : undefined,
                                entityId: achEntityId,
                              });
                            })}
                          </div>
                        `
                      : nothing
                  }
                </div>
              `
            : nothing
        }

        <div class="hc-din-meta">
          <span class="hc-din-source">${sourceLabel}</span>
          ${
            concept.area_outside_standard_range
              ? html`
                  <span class="hc-din-area-note">
                    <ha-icon icon="mdi:information-outline" aria-hidden="true"></ha-icon>
                    <span>${house.din_area_range_note}</span>
                  </span>
                `
              : nothing
          }
          <span class="hc-din-disclaimer">${house.din_disclaimer}</span>
        </div>
      </div>
    </details>
  `;
}
