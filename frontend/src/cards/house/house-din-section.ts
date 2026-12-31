/**
 * Stateless DIN 1946-6 ventilation concept & diagnostics section template
 * for `custom:meltem-house-control-card`.
 */

import { html, nothing, type TemplateResult } from "lit";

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
  type DinStageKey,
  dinLevelIcon,
  dinLevelLabel,
  dinLevelTone,
  dinStageSegmentFills,
  formatDinHouseAirChange,
  formatDinSourceLabel,
  formatDinTargetRatio,
  formatDinUnderVentBanner,
  type HouseLabels,
  resolveDinEntityId,
} from "./house-logic.ts";

const _DIN_STAGE_INDEX: Readonly<Record<DinStageKey, 0 | 1 | 2 | 3>> = {
  fl: 0,
  rl: 1,
  nl: 2,
  il: 3,
};

export function renderHouseVentilationConcept(opts: {
  readonly host: HTMLElement;
  readonly data: HouseOverviewPayload;
  readonly allowRoomNav: boolean;
  readonly lang: string;
  readonly house: HouseLabels;
  readonly common: CommonLabels;
}): TemplateResult | typeof nothing {
  const { host, data, allowRoomNav, lang, house, common } = opts;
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

  return html`
    <details class="hc-din-disclosure">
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
                <div class="hc-din-stages" role="list" style=${stageColsStyle}>
                  ${stages.map(
                    (stage) => html`
                      <div
                        class="hc-din-stage ${stage.isCurrent ? `is-current tone-${levelTone}` : ""}"
                        role="listitem"
                        aria-current=${stage.isCurrent ? "step" : nothing}
                        data-stage=${stage.key}
                      >
                        <span class="hc-din-stage-head">
                          <span class="hc-din-stage-code">${stage.code}</span>
                          ${
                            stage.isCurrent
                              ? html`
                                  <ha-icon
                                    class="hc-din-stage-check"
                                    icon="mdi:check"
                                    aria-hidden="true"
                                  ></ha-icon>
                                `
                              : nothing
                          }
                        </span>
                        <span class="hc-din-stage-val">${stage.formattedAirflow}</span>
                        <span class="hc-din-stage-name">${stage.label}</span>
                      </div>
                    `,
                  )}
                </div>
              `
            : nothing
        }

        ${
          roomAchItems.length > 0 || houseAchSummary !== null
            ? html`
                <div class="hc-din-ach-block">
                  <div class="hc-din-ach-head">
                    <span class="hc-din-ach-heading">${house.din_room_ach_heading}</span>
                    ${
                      houseAchSummary !== null
                        ? html`
                            <span class="hc-din-house-ach">
                              <span
                                class="hc-din-house-ach-text"
                                title=${houseAchSummary.tooltip ?? nothing}
                              >
                                ${houseAchSummary.label}
                              </span>
                              ${
                                houseAchSummary.tooltip !== null
                                  ? html`
                                      <mv-tooltip
                                        .text=${houseAchSummary.tooltip}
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
                              return renderEntityChip(host, {
                                icon: "mdi:weather-windy",
                                label: room.label,
                                compact: true,
                                extraClass: isInteractive
                                  ? "hc-din-ach-chip"
                                  : "hc-din-ach-chip is-static",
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
