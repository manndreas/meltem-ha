/**
 * Stateless compact tile layout template for `custom:meltem-room-card`.
 */

import { html, nothing, type TemplateResult } from "lit";

import type { RoomOverviewPayload } from "../../generated/ws_types.ts";
import { cleanEntityId, resolveTemperatureUnit } from "../../shared/format.ts";
import type { HomeAssistant } from "../../types.ts";
import {
  chipToneClass,
  iconBadgeToneClass,
  renderLiveRegion,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { dispatchMoreInfo, interpolateTemplate, navigateToLovelacePath } from "../shared.ts";
import {
  type RoomRenderView,
  renderRoomCoupledSlider,
  renderRoomInlineWriteChip,
  renderRoomMeasuredNote,
  renderRoomPowerButton,
  renderRoomSplitReadout,
} from "./room-controls.ts";
import { renderRoomEntityMetric } from "./room-kpis.ts";
import { buildTileKpis, computeTileAlert, isRoomInitializing } from "./room-logic.ts";

export function renderRoomTileLayout(opts: {
  readonly host: HTMLElement;
  readonly hass: HomeAssistant | null | undefined;
  readonly view: RoomRenderView;
  readonly busy: boolean;
  readonly animPaused: boolean;
  readonly previewSupply: number | null;
  readonly onRetryLoad: () => void;
  readonly onTogglePower: (data: RoomOverviewPayload) => void;
  readonly onCoupledPreview: (value: number) => void;
  readonly onCoupledCancel: () => void;
  readonly onCoupledCommit: (value: number) => void;
}): TemplateResult {
  const {
    host,
    hass,
    view,
    busy,
    animPaused,
    previewSupply,
    onRetryLoad,
    onTogglePower,
    onCoupledPreview,
    onCoupledCancel,
    onCoupledCommit,
  } = opts;
  const {
    data,
    room,
    common,
    lang,
    tone,
    badgeTone,
    fanVisual,
    modeBadge,
    headline,
    writeBadge,
    inlineWriteBadge,
    showHeader,
    navPath,
    moreInfoEntity,
    kpiMode,
    err,
    writeAnnouncement,
  } = view;
  const tileAlert = computeTileAlert(data, room, common, writeBadge);
  const tileKpis = buildTileKpis(
    data,
    common,
    kpiMode,
    lang,
    resolveTemperatureUnit(hass, cleanEntityId(data.entities.extract_air_temperature)),
    room,
  );
  const canOpenMain = Boolean(navPath || moreInfoEntity);
  const onMainClick = () => {
    if (navPath) {
      navigateToLovelacePath(navPath, { host });
    } else if (moreInfoEntity) {
      dispatchMoreInfo(host, moreInfoEntity);
    }
  };
  const showModeChip = inlineWriteBadge === null;

  const subRow = html`
    <span class="mv-tile-sub">
      ${
        headline.mode === "split"
          ? renderRoomSplitReadout(view, "tile")
          : html`
              <span
                class="mv-tile-flow ${
                  headline.mode === "unavailable" || headline.mode === "unknown" ? "is-muted" : ""
                } ${
                  headline.mode === "pending_balanced"
                    ? `mv-pending-pulse${animPaused ? " is-paused" : ""}`
                    : ""
                }"
              >
                ${
                  headline.mode === "unknown"
                    ? html`
                        <span aria-hidden="true">${headline.primary}</span>
                        <span class="mv-sr-only">${common.unknown}</span>
                      `
                    : headline.mode === "unavailable"
                      ? html`
                          <span aria-hidden="true">${headline.primary}</span>
                          ${
                            !showModeChip
                              ? html`
                                  <span class="mv-sr-only">
                                    ${
                                      data.gateway_connected === false
                                        ? common.gateway_offline
                                        : isRoomInitializing(data)
                                          ? common.initializing
                                          : common.unavailable
                                    }
                                  </span>
                                `
                              : nothing
                          }
                        `
                      : headline.mode === "pending_balanced"
                        ? html`<bdi dir="ltr">${headline.primary}</bdi>`
                        : html`<span>${headline.primary}</span>`
                }
                ${
                  headline.secondary
                    ? html`<span
                        class="mv-tile-unit"
                        aria-hidden=${
                          headline.mode === "unavailable" || headline.mode === "unknown"
                            ? "true"
                            : nothing
                        }
                      >${headline.secondary}</span>`
                    : nothing
                }
              </span>
            `
      }
      ${
        inlineWriteBadge
          ? renderRoomInlineWriteChip(view, "tile", animPaused)
          : html`
              <span
                class="mv-chip is-compact mv-tile-mode-chip${chipToneClass(modeBadge.tone)}${isRoomInitializing(data) ? " is-muted" : ""}"
              >
                <ha-icon icon=${modeBadge.icon} aria-hidden="true"></ha-icon>
                <span class="mv-tile-mode-label">${modeBadge.label}</span>
              </span>
            `
      }
    </span>
  `;

  const tileMainContent = html`
    ${
      showHeader
        ? html`
            <span
              class="mv-icon-badge mv-tile-icon${iconBadgeToneClass(badgeTone)}"
              aria-hidden="true"
            >
              <ha-icon class="mv-fan-rotor" icon=${fanVisual.icon} aria-hidden="true"></ha-icon>
            </span>
            <span class="mv-tile-info">
              <span class="mv-tile-name">${data.name}</span>
              ${subRow}
            </span>
          `
        : html`<span class="mv-tile-info">${subRow}</span>`
    }
  `;

  const alertEntityId = cleanEntityId(tileAlert?.entityId);
  const alertAriaLabel = tileAlert
    ? tileAlert.count > 1
      ? interpolateTemplate(room.tile_alerts_aria, {
          count: tileAlert.count,
          label: tileAlert.label,
        })
      : tileAlert.label
    : "";
  const alertCanClick = Boolean(tileAlert && (alertEntityId || navPath));
  const onAlertClick = () => {
    if (alertEntityId) {
      dispatchMoreInfo(host, alertEntityId);
    } else if (navPath) {
      navigateToLovelacePath(navPath, { host });
    }
  };
  const alertInner = tileAlert
    ? html`
        <ha-icon icon=${tileAlert.icon} aria-hidden="true"></ha-icon>
        ${
          tileAlert.count > 1
            ? html`<span class="mv-tile-alert-count">${tileAlert.count}</span>`
            : nothing
        }
      `
    : nothing;

  return html`
    <ha-card class="mv-room-card is-tile tone-${tone}">
      ${renderLiveRegion({
        content: writeAnnouncement ? html`${writeAnnouncement}` : nothing,
        role: "status",
        politeness: "polite",
        extraClass: "mv-sr-only",
      })}
      <div class="mv-stack">
        ${renderPostLoadErrorBanner(err, common.retry, onRetryLoad)}

        <div class="mv-tile-row">
          ${
            showHeader && canOpenMain
              ? html`
                  <button
                    type="button"
                    class="mv-tile-main mv-tile-main-btn"
                    title=${navPath ? common.open_details : nothing}
                    @click=${onMainClick}
                  >
                    ${tileMainContent}
                  </button>
                `
              : html`<div class="mv-tile-main">${tileMainContent}</div>`
          }

          <div class="mv-tile-actions">
            ${
              tileAlert
                ? alertCanClick
                  ? html`
                      <button
                        type="button"
                        class="mv-tile-alert is-${tileAlert.severity}"
                        aria-label=${alertAriaLabel}
                        title=${tileAlert.label}
                        @click=${onAlertClick}
                      >
                        ${alertInner}
                      </button>
                    `
                  : html`
                      <span
                        class="mv-tile-alert is-${tileAlert.severity}"
                        role="img"
                        aria-label=${alertAriaLabel}
                        title=${tileAlert.label}
                      >
                        ${alertInner}
                      </span>
                    `
                : nothing
            }

            ${renderRoomPowerButton(view, {
              busy,
              extraClass: "mv-tile-power",
              onTogglePower,
            })}
          </div>
        </div>

        ${renderRoomCoupledSlider(view, {
          className: "mv-tile-slider",
          previewSupply,
          animPaused,
          onPreview: onCoupledPreview,
          onCancel: onCoupledCancel,
          onCommit: onCoupledCommit,
        })}
        ${renderRoomMeasuredNote(view)}

        ${
          tileKpis.length > 0
            ? html`
                <div class="mv-tile-kpis">
                  ${tileKpis.map((item) => {
                    const ariaText = item.srStatus
                      ? `${item.label}: ${item.value} (${item.srStatus})`
                      : `${item.label}: ${item.value}`;
                    return renderRoomEntityMetric(host, {
                      baseClass: "mv-metric-item mv-kpi-chip mv-tile-kpi-item",
                      icon: item.icon,
                      label: item.label,
                      srLabel: true,
                      value: item.value,
                      srStatus: item.srStatus,
                      entityId: item.entityId,
                      tone: item.tone,
                      title: ariaText,
                      ariaLabel: ariaText,
                    });
                  })}
                </div>
              `
            : nothing
        }
      </div>
    </ha-card>
  `;
}
