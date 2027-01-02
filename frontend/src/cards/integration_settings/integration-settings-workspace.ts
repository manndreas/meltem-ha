/**
 * Split-pane Settings Workspace renderer for
 * `custom:meltem-integration-settings-card` (`layout: "workspace"`).
 *
 * Renders an auto-collapsing tree navigation sidebar on wide containers
 * (`>= 740px`) and a compact section/subpage `<select>` switcher on narrow
 * viewports, giving every Integration & Dashboard group and every per-device
 * settings category its own clean, accordion-free page.
 */

import { html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import "./embedded-card-host.ts";
import type { IntegrationSettingsCardI18nKey } from "../../generated/i18n/integration_settings.ts";
import { formatDecimal, formatInteger } from "../../shared/format.ts";
import type {
  DeviceConfigHubPayload,
  DeviceConfigHubUnitPayload,
  HomeAssistant,
  IntegrationSettingsRoomPayload,
} from "../../types.ts";
import {
  chipToneClass,
  type MenuItemOption,
  renderActionErrorBox,
  renderAlertRow,
  renderLiveRegion,
  renderMenuPanel,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { handleSpaLinkClick, navigateToLovelacePath } from "../shared.ts";
import {
  type GatewayPairingBadge,
  renderReloadBanner,
  renderSupportFooter,
} from "./integration-settings-gateway.ts";
import {
  INTEGRATION_SETTINGS_SECTIONS,
  type IntegrationSettingsSectionId,
  isUnauthorizedSettingsError,
  orderedDraftRooms,
} from "./integration-settings-logic.ts";
import {
  type IntegrationSettingsSectionContext,
  renderIntegrationSettingsSectionBody,
  safeInternalUrl,
  sectionIcon,
  sectionTitleKey,
} from "./integration-settings-sections.ts";

export type WorkspaceNodeId = IntegrationSettingsSectionId | "hub" | `room:${string}`;
export type WorkspaceRoomSubpage =
  "keypad" | "programs" | "cross_air" | "standby" | "sensors" | "external_input" | "schedule";

export const WORKSPACE_ROOM_SUBPAGES: readonly WorkspaceRoomSubpage[] = [
  "keypad",
  "programs",
  "cross_air",
  "standby",
  "sensors",
  "external_input",
  "schedule",
];

export interface PendingWorkspaceDirtyGuard {
  readonly unitName: string | null;
}

export interface EmbeddedDirtyChangeDetail {
  readonly dirty?: boolean;
  readonly dirtySections?: readonly string[];
  readonly unitKey?: string | null;
}

export interface SettingsWorkspaceRenderContext extends IntegrationSettingsSectionContext {
  readonly host: HTMLElement & { readonly updateComplete: Promise<unknown> };
  readonly hass: HomeAssistant | null;
  readonly showHeader: boolean;
  readonly showSupportLinks: boolean;
  readonly entryId: string | null;
  readonly roomNavigationEnabled: boolean;
  readonly hubPayload: DeviceConfigHubPayload | null;
  readonly activeNode: WorkspaceNodeId;
  readonly roomSubpage: WorkspaceRoomSubpage;
  readonly roomMenuOpen?: boolean;
  readonly devicesExpanded: boolean;
  readonly dirtySections: ReadonlySet<IntegrationSettingsSectionId>;
  readonly dirtyCount: number;
  readonly embeddedDirtyUnitKey?: string | null;
  readonly embeddedDirtySections?: ReadonlySet<string>;
  readonly pendingNavGuard?: PendingWorkspaceDirtyGuard | null;
  readonly reloadRecommended: boolean;
  readonly holdingOver: boolean;
  readonly pairingBadge: GatewayPairingBadge | null;
  readonly unbindDisabled: boolean;
  readonly widgetError: string | null;
  readonly actionError: string | null;
  readonly dialogs?: TemplateResult | typeof nothing;
  readonly onSelectNode: (node: WorkspaceNodeId) => boolean | undefined;
  readonly onSelectRoomSubpage: (page: WorkspaceRoomSubpage) => boolean | undefined;
  readonly onConfirmDiscardNav?: () => void;
  readonly onCancelDirtyNav?: () => void;
  readonly onEmbeddedDirtyChange?: (ev: CustomEvent<EmbeddedDirtyChangeDetail>) => void;
  readonly onEmbeddedCopyClose?: () => void;
  readonly onToggleRoomMenu?: () => void;
  readonly onCloseRoomMenu?: () => void;
  readonly onRefreshUnit?: () => void;
  readonly onCopyUnit?: () => void;
  readonly onOpenUnbindModal: (unit: { readonly name: string; readonly slave: number }) => void;
  readonly onToggleDevicesBranch: () => void;
  readonly onRetryWidget: () => void;
  readonly onReloadPage: () => void;
  readonly onDismissActionError: () => void;
  readonly onDiscard: () => void;
  readonly onSubmit: (ev: Event) => void;
}

const _SECTION_DESC_KEYS: Readonly<
  Record<IntegrationSettingsSectionId, IntegrationSettingsCardI18nKey>
> = {
  dashboard: "workspace_desc_dashboard",
  physics: "workspace_desc_physics",
  filters: "workspace_desc_filters",
  advanced: "workspace_desc_advanced",
};

const _SUBPAGE_LABEL_KEYS: Readonly<Record<WorkspaceRoomSubpage, IntegrationSettingsCardI18nKey>> =
  {
    keypad: "workspace_page_keypad",
    programs: "workspace_page_programs",
    cross_air: "workspace_page_cross_air",
    standby: "workspace_page_standby",
    sensors: "workspace_page_sensors",
    external_input: "workspace_page_external_input",
    schedule: "workspace_page_schedule",
  };

function _subpageLabelKey(
  page: WorkspaceRoomSubpage,
  room: IntegrationSettingsRoomPayload,
): IntegrationSettingsCardI18nKey {
  if (page === "standby" && room.profile_label.includes("M-WRG-S")) {
    return "workspace_page_standby_no_leds";
  }
  return _SUBPAGE_LABEL_KEYS[page];
}

export function parseWorkspaceRoomSubpage(raw: string | null | undefined): WorkspaceRoomSubpage {
  if (!raw) return "keypad";
  // Migrate legacy "settings" tab storage cleanly to the primary subpage.
  if (raw === "settings") return "keypad";
  return WORKSPACE_ROOM_SUBPAGES.find((page) => page === raw) ?? "keypad";
}

export function roomSubpagesFor(
  room: IntegrationSettingsRoomPayload,
): readonly WorkspaceRoomSubpage[] {
  const pages: WorkspaceRoomSubpage[] = ["keypad", "programs", "cross_air", "standby"];
  if (room.has_humidity_sensor) {
    pages.push("sensors");
  }
  pages.push("external_input", "schedule");
  return pages;
}

export function resolveRoomSubpage(
  candidate: WorkspaceRoomSubpage,
  room: IntegrationSettingsRoomPayload,
): WorkspaceRoomSubpage {
  const allowed = roomSubpagesFor(room);
  return allowed.includes(candidate) ? candidate : "keypad";
}

export function isIntegrationSectionNode(
  node: WorkspaceNodeId,
): node is IntegrationSettingsSectionId {
  return node === "dashboard" || node === "physics" || node === "filters" || node === "advanced";
}

export function extractRoomKeyFromNode(node: WorkspaceNodeId): string | null {
  return node.startsWith("room:") ? node.slice(5) : null;
}

export function resolveWorkspaceNode(
  candidate: string | null | undefined,
  rooms: readonly IntegrationSettingsRoomPayload[],
): WorkspaceNodeId {
  if (!candidate) return "dashboard";
  if (
    candidate === "dashboard" ||
    candidate === "physics" ||
    candidate === "filters" ||
    candidate === "advanced"
  ) {
    return candidate;
  }
  if (candidate === "hub" && rooms.length > 0) {
    return "hub";
  }
  if (candidate.startsWith("room:")) {
    const key = candidate.slice(5);
    if (rooms.some((room) => room.key === key)) {
      return `room:${key}`;
    }
  }
  return "dashboard";
}

function _navMetaForSection(
  sectionId: IntegrationSettingsSectionId,
  ctx: SettingsWorkspaceRenderContext,
): string {
  const { draft, payload, lang, t } = ctx;
  switch (sectionId) {
    case "dashboard": {
      const count = payload.rooms.length;
      return count === 1
        ? t("workspace_nav_meta_dashboard_one")
        : t("workspace_nav_meta_dashboard", { count: formatInteger(count, lang) });
    }
    case "physics": {
      const areaTrim = draft.living_area_m2.trim();
      if (!areaTrim) return "–";
      const parsed = Number(areaTrim.replace(",", "."));
      const areaStr = Number.isFinite(parsed)
        ? formatDecimal(parsed, parsed % 1 === 0 ? 0 : 1, lang)
        : areaTrim;
      return `${areaStr} m²`;
    }
    case "filters":
      if (draft.filter_check_mode === "off") return t("workspace_nav_meta_filters_off");
      if (draft.filter_check_mode === "half_year") {
        return t("workspace_nav_meta_filters_half_year");
      }
      return t("workspace_nav_meta_filters_custom", {
        days: draft.filter_check_days.trim() || "182",
      });
    case "advanced": {
      const parsed = Number(draft.max_requests_per_second.replace(",", "."));
      const rateStr = Number.isFinite(parsed)
        ? formatDecimal(parsed, 1, lang)
        : draft.max_requests_per_second;
      return `${rateStr} ${t("request_rate_unit")}`;
    }
  }
}

function _roomDotTone(
  hubUnit: DeviceConfigHubUnitPayload | undefined,
  hubPayload: DeviceConfigHubPayload | null,
): "ok" | "error" | "muted" {
  if (hubPayload?.gateway_connected === false) return "error";
  if (!hubUnit) return "muted";
  if (!hubUnit.available && hubUnit.initializing !== true) return "error";
  if (!hubUnit.available) return "muted";
  return "ok";
}

function _renderWorkspaceHeader(
  ctx: SettingsWorkspaceRenderContext,
  roomCount: number,
): TemplateResult | typeof nothing {
  if (!ctx.showHeader) return nothing;
  const { payload, dirtyCount, lang, t } = ctx;
  const integrationUrl = safeInternalUrl(payload.integration_url);
  const subtitle =
    roomCount === 0
      ? t("workspace_subtitle_zero")
      : roomCount === 1
        ? t("workspace_subtitle_one")
        : t("workspace_subtitle", { count: formatInteger(roomCount, lang) });

  return html`
    <div class="ig-ws-header">
      <div class="ig-ws-header-lead">
        <span class="mv-icon-badge is-primary" aria-hidden="true">
          <ha-icon icon="mdi:cog-outline" aria-hidden="true"></ha-icon>
        </span>
        <div class="ig-ws-header-copy">
          <h2 class="mv-card-title">${t("workspace_title")}</h2>
          <p class="ig-ws-header-sub">${subtitle}</p>
        </div>
      </div>
      <div class="ig-ws-header-actions">
        ${
          dirtyCount > 0
            ? html`<span class="mv-chip is-compact is-primary">${t("workspace_unsaved_pill")}</span>`
            : nothing
        }
        ${
          integrationUrl
            ? html`
                <a
                  class="mv-btn-secondary ig-toolbar-btn"
                  href=${integrationUrl}
                  @click=${(ev: MouseEvent) => handleSpaLinkClick(ev, integrationUrl)}
                >
                  <span>${t("workspace_ha_integration_short")}</span>
                  <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                </a>
              `
            : nothing
        }
      </div>
    </div>
  `;
}

function _renderMobileNav(
  ctx: SettingsWorkspaceRenderContext,
  rooms: readonly IntegrationSettingsRoomPayload[],
  activeRoom: IntegrationSettingsRoomPayload | null,
): TemplateResult {
  const { uid, activeNode, roomSubpage, t } = ctx;
  const subpages = activeRoom ? roomSubpagesFor(activeRoom) : [];
  const resolvedSubpage = activeRoom ? resolveRoomSubpage(roomSubpage, activeRoom) : "keypad";

  return html`
    <div class="ig-ws-mobile-nav ${activeRoom ? "has-subpage" : ""}">
      <div class="ig-ws-mobile-field">
        <label class="mv-sr-only" for="${uid}-ws-mobile-sel">
          ${t("workspace_mobile_section_label")}
        </label>
        <select
          id="${uid}-ws-mobile-sel"
          class="ig-select"
          .value=${live(activeNode)}
          @change=${(ev: Event) => {
            const sel = ev.target as HTMLSelectElement;
            const committed = ctx.onSelectNode(resolveWorkspaceNode(sel.value, rooms));
            if (committed === false) {
              sel.value = activeNode;
            }
          }}
        >
          <optgroup label=${t("workspace_group_integration")}>
            ${INTEGRATION_SETTINGS_SECTIONS.map((sectionId) => {
              const baseLabel = t(sectionTitleKey(sectionId));
              const label =
                sectionId === "advanced" && ctx.canManage && ctx.pairingBadge
                  ? `${baseLabel} (${ctx.pairingBadge.label})`
                  : baseLabel;
              return html`
                <option value=${sectionId} ?selected=${activeNode === sectionId}>
                  ${label}
                </option>
              `;
            })}
          </optgroup>
          ${
            rooms.length > 0
              ? html`
                  <optgroup label=${t("workspace_group_devices")}>
                    <option value="hub" ?selected=${activeNode === "hub"}>
                      ${t("workspace_hub_label")}
                    </option>
                    ${rooms.map((room) => {
                      const nodeId = `room:${room.key}` as const;
                      return html`
                        <option value=${nodeId} ?selected=${activeNode === nodeId}>
                          ${room.name} (#${room.slave})
                        </option>
                      `;
                    })}
                  </optgroup>
                `
              : nothing
          }
        </select>
      </div>
      ${
        activeRoom
          ? html`
              <div class="ig-ws-mobile-field">
                <label class="mv-sr-only" for="${uid}-ws-mobile-subpage">
                  ${t("workspace_mobile_subpage_label")}
                </label>
                <select
                  id="${uid}-ws-mobile-subpage"
                  class="ig-select"
                  .value=${live(resolvedSubpage)}
                  @change=${(ev: Event) => {
                    const sel = ev.target as HTMLSelectElement;
                    const committed = ctx.onSelectRoomSubpage(parseWorkspaceRoomSubpage(sel.value));
                    if (committed === false) {
                      sel.value = resolvedSubpage;
                    }
                  }}
                >
                  ${subpages.map(
                    (page) => html`
                      <option value=${page} ?selected=${resolvedSubpage === page}>
                        ${t(_subpageLabelKey(page, activeRoom))}
                      </option>
                    `,
                  )}
                </select>
              </div>
            `
          : nothing
      }
    </div>
  `;
}

function _renderTreeSidebar(
  ctx: SettingsWorkspaceRenderContext,
  rooms: readonly IntegrationSettingsRoomPayload[],
  hubByKey: ReadonlyMap<string, DeviceConfigHubUnitPayload>,
): TemplateResult {
  const { uid, activeNode, roomSubpage, dirtySections, errors, devicesExpanded, lang, t } = ctx;
  const branchListId = `${uid}-ws-devices-list`;

  return html`
    <nav class="ig-ws-sidebar" aria-label=${t("workspace_nav_aria")}>
      <div class="ig-ws-nav-group">
        <div class="ig-ws-group-title">${t("workspace_group_integration")}</div>
        <div class="ig-ws-nav-list">
          ${INTEGRATION_SETTINGS_SECTIONS.map((sectionId) => {
            const isActive = activeNode === sectionId;
            const isDirty = dirtySections.has(sectionId);
            const hasError = errors.some((err) => err.section === sectionId);
            return html`
              <button
                type="button"
                class="ig-ws-nav-btn ${isActive ? "is-active" : ""}"
                aria-current=${isActive ? "page" : nothing}
                @click=${() => ctx.onSelectNode(sectionId)}
              >
                <span class="ig-ws-nav-lead">
                  <ha-icon
                    class="ig-ws-nav-icon"
                    icon=${sectionIcon(sectionId)}
                    aria-hidden="true"
                  ></ha-icon>
                  <span class="ig-ws-nav-label">${t(sectionTitleKey(sectionId))}</span>
                </span>
                <span class="ig-ws-nav-trail">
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
                  ${
                    sectionId === "advanced" && ctx.canManage && ctx.pairingBadge
                      ? html`
                          <span
                            class="mv-chip is-compact${chipToneClass(
                              ctx.pairingBadge.tone === "muted" ? undefined : ctx.pairingBadge.tone,
                            )} ig-ws-pairing-chip"
                          >
                            ${ctx.pairingBadge.label}
                          </span>
                        `
                      : html`<span class="ig-ws-nav-meta">${_navMetaForSection(sectionId, ctx)}</span>`
                  }
                </span>
              </button>
            `;
          })}
        </div>
      </div>

      ${
        rooms.length > 0
          ? html`
              <div class="ig-ws-nav-group ig-ws-nav-group-sep">
                <div class="ig-ws-group-title">${t("workspace_group_devices")}</div>
                <div class="ig-ws-nav-list">
                  <button
                    type="button"
                    class="ig-ws-nav-btn ${activeNode === "hub" ? "is-active" : ""}"
                    aria-current=${activeNode === "hub" ? "page" : nothing}
                    @click=${() => ctx.onSelectNode("hub")}
                  >
                    <span class="ig-ws-nav-lead">
                      <ha-icon
                        class="ig-ws-nav-icon"
                        icon="mdi:compare-horizontal"
                        aria-hidden="true"
                      ></ha-icon>
                      <span class="ig-ws-nav-label">${t("workspace_hub_label")}</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    class="ig-ws-branch-btn"
                    aria-expanded=${devicesExpanded ? "true" : "false"}
                    aria-controls=${devicesExpanded ? branchListId : nothing}
                    @click=${() => ctx.onToggleDevicesBranch()}
                  >
                    <ha-icon
                      class="ig-ws-branch-chevron ${devicesExpanded ? "is-open" : ""}"
                      icon="mdi:chevron-right"
                      aria-hidden="true"
                    ></ha-icon>
                    <span class="ig-ws-branch-label">
                      ${t("workspace_devices_branch", {
                        count: formatInteger(rooms.length, lang),
                      })}
                    </span>
                  </button>

                  ${
                    devicesExpanded
                      ? html`
                          <div class="ig-ws-room-list" id=${branchListId}>
                            ${rooms.map((room) => {
                              const nodeId = `room:${room.key}` as const;
                              const isExpandedRoom = activeNode === nodeId;
                              const hubUnit = hubByKey.get(room.key);
                              const dotTone = _roomDotTone(hubUnit, ctx.hubPayload);
                              const subpages = isExpandedRoom ? roomSubpagesFor(room) : [];
                              const resolvedSubpage = isExpandedRoom
                                ? resolveRoomSubpage(roomSubpage, room)
                                : "keypad";
                              const subListId = `${uid}-ws-sub-${room.key}`;
                              const scheduleCount = hubUnit?.schedule_count ?? 0;
                              const isRoomDirty = ctx.embeddedDirtyUnitKey === room.key;

                              return html`
                                <div class="ig-ws-room-branch">
                                  <button
                                    type="button"
                                    class="ig-ws-nav-btn ig-ws-room-btn ${isExpandedRoom ? "is-expanded" : ""}"
                                    aria-expanded=${isExpandedRoom ? "true" : "false"}
                                    aria-controls=${isExpandedRoom ? subListId : nothing}
                                    @click=${() => ctx.onSelectNode(nodeId)}
                                  >
                                    <span class="ig-ws-nav-lead">
                                      <ha-icon
                                        class="ig-ws-room-chevron ${isExpandedRoom ? "is-open" : ""}"
                                        icon="mdi:chevron-right"
                                        aria-hidden="true"
                                      ></ha-icon>
                                      <span
                                        class="ig-ws-status-dot tone-${dotTone}"
                                        aria-hidden="true"
                                      ></span>
                                      <span class="ig-ws-nav-label">${room.name}</span>
                                    </span>
                                    <span class="ig-ws-nav-trail">
                                      ${isRoomDirty ? html`<span class="ig-dirty-dot" aria-hidden="true"></span>` : nothing}
                                      <span class="ig-ws-nav-meta">#${room.slave}</span>
                                    </span>
                                  </button>

                                  ${
                                    isExpandedRoom
                                      ? html`
                                          <div class="ig-ws-subpage-list" id=${subListId}>
                                            ${subpages.map((page) => {
                                              const isPageActive = resolvedSubpage === page;
                                              const isSubDirty =
                                                isRoomDirty &&
                                                (page === "schedule"
                                                  ? resolvedSubpage === "schedule"
                                                  : Boolean(ctx.embeddedDirtySections?.has(page)));
                                              return html`
                                                <button
                                                  type="button"
                                                  class="ig-ws-nav-btn ig-ws-subpage-btn ${isPageActive ? "is-active" : ""}"
                                                  aria-current=${isPageActive ? "page" : nothing}
                                                  @click=${() => ctx.onSelectRoomSubpage(page)}
                                                >
                                                  <span class="ig-ws-nav-label">
                                                    ${t(_subpageLabelKey(page, room))}
                                                  </span>
                                                  <span class="ig-ws-nav-trail">
                                                    ${isSubDirty ? html`<span class="ig-dirty-dot" aria-hidden="true"></span>` : nothing}
                                                    ${
                                                      page === "schedule" && scheduleCount > 0
                                                        ? html`<span class="ig-ws-nav-meta"
                                                            >${formatInteger(
                                                              scheduleCount,
                                                              lang,
                                                            )}</span
                                                          >`
                                                        : nothing
                                                    }
                                                  </span>
                                                </button>
                                              `;
                                            })}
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
                </div>
              </div>
            `
          : nothing
      }
    </nav>
  `;
}

function _renderIntegrationDetailPane(
  sectionId: IntegrationSettingsSectionId,
  ctx: SettingsWorkspaceRenderContext,
): TemplateResult {
  const { payload, canManage, saving, dirtyCount, reloadRecommended, actionError, t, tc } = ctx;

  return html`
    <form class="ig-ws-form" novalidate @submit=${(ev: Event) => ctx.onSubmit(ev)}>
      <div class="ig-ws-detail-body">
        <div class="ig-ws-detail-head">
          <h3 class="ig-ws-detail-title">${t(sectionTitleKey(sectionId))}</h3>
          <p class="ig-ws-detail-desc">${t(_SECTION_DESC_KEYS[sectionId])}</p>
        </div>

        ${
          !canManage
            ? renderAlertRow({
                severity: "info",
                icon: "mdi:lock-outline",
                title: t("readonly_admin_hint"),
              })
            : nothing
        }

        <div class="ig-ws-section-fields">
          ${renderIntegrationSettingsSectionBody(sectionId, ctx)}
        </div>

        ${renderLiveRegion({
          role: "alert",
          politeness: "assertive",
          content: renderActionErrorBox({
            message: actionError,
            dismissLabel: tc("close"),
            onDismiss: () => ctx.onDismissActionError(),
          }),
        })}
      </div>

      ${
        payload.can_manage
          ? html`
              <div class="ig-ws-save-bar ${dirtyCount > 0 || saving ? "is-dirty" : ""}">
                ${
                  dirtyCount > 0 || saving
                    ? html`
                        <span class="ig-save-status">
                          ${
                            dirtyCount === 1
                              ? t("unsaved_changes_one")
                              : t("unsaved_changes", { count: dirtyCount })
                          }
                        </span>
                        <div class="ig-save-actions">
                          <button
                            type="button"
                            class="mv-btn-secondary"
                            ?disabled=${saving}
                            @click=${() => ctx.onDiscard()}
                          >
                            ${t("discard")}
                          </button>
                          <button type="submit" class="mv-btn-primary" ?disabled=${saving}>
                            ${saving ? t("saving") : t("save_changes_count", { count: dirtyCount })}
                          </button>
                        </div>
                      `
                    : reloadRecommended
                      ? html`
                          <span class="ig-ws-save-hint">${t("reload_hint")}</span>
                          <div class="ig-save-actions">
                            <button
                              type="button"
                              class="mv-btn-secondary ig-toolbar-btn"
                              @click=${() => ctx.onReloadPage()}
                            >
                              ${t("reload_btn")}
                            </button>
                          </div>
                        `
                      : html`
                          <span class="ig-ws-save-hint">${t("workspace_all_saved")}</span>
                          <div class="ig-save-actions">
                            <button type="submit" class="mv-btn-primary" disabled>
                              ${t("save_changes")}
                            </button>
                          </div>
                        `
                }
              </div>
            `
          : nothing
      }
    </form>
  `;
}

function _renderHubDetailPane(ctx: SettingsWorkspaceRenderContext): TemplateResult {
  const { entryId, roomNavigationEnabled, hass, t } = ctx;
  const hubConfig: Record<string, unknown> = {
    show_header: false,
    room_navigation_enabled: roomNavigationEnabled,
  };
  if (entryId) hubConfig.entry_id = entryId;

  return html`
    <div class="ig-ws-detail-body">
      <div class="ig-ws-detail-head">
        <h3 class="ig-ws-detail-title">${t("workspace_hub_label")}</h3>
        <p class="ig-ws-detail-desc">${t("workspace_hub_desc")}</p>
      </div>
      <mv-embedded-card-host
        .cardTag=${"meltem-device-config-hub-card"}
        .cardConfig=${hubConfig}
        .hass=${hass}
        .language=${ctx.lang}
      ></mv-embedded-card-host>
    </div>
  `;
}

function _renderRoomDetailPane(
  room: IntegrationSettingsRoomPayload,
  hubUnit: DeviceConfigHubUnitPayload | undefined,
  ctx: SettingsWorkspaceRenderContext,
): TemplateResult {
  const { entryId, roomSubpage, roomNavigationEnabled, hass, host, t } = ctx;
  const resolvedSubpage = resolveRoomSubpage(roomSubpage, room);
  const pageTitle = t(_subpageLabelKey(resolvedSubpage, room));

  const metaParts: string[] = [];
  const profileLabel = hubUnit?.profile_label || room.profile_label;
  if (profileLabel) metaParts.push(profileLabel);
  if (room.floor_name) metaParts.push(room.floor_name);
  metaParts.push(`#${room.slave}`);

  const canOpenRoom = Boolean(roomNavigationEnabled && hubUnit?.room_path);

  const unitSettingsConfig: Record<string, unknown> = {
    unit: room.key,
    show_header: false,
    show_unit_badge: false,
    show_profile_badge: false,
    hide_toolbar_actions: true,
    active_section: resolvedSubpage === "schedule" ? "keypad" : resolvedSubpage,
  };
  if (entryId) unitSettingsConfig.entry_id = entryId;

  const scheduleConfig: Record<string, unknown> = {
    unit: room.key,
    show_header: false,
    show_unit_badge: false,
    show_profile_badge: false,
    gateway_clock_status: ctx.payload.gateway?.clock_status ?? null,
  };
  if (entryId) scheduleConfig.entry_id = entryId;

  const deviceUrl = safeInternalUrl(room.device_url);
  const showOpenRoom = Boolean(canOpenRoom && hubUnit?.room_path);
  const isSettingsSubpage = resolvedSubpage !== "schedule";
  const unitAvailable = hubUnit ? hubUnit.available : true;
  const closeMenu = () => ctx.onCloseRoomMenu?.();

  const unitActionItems: MenuItemOption[] = [];
  if (isSettingsSubpage && ctx.canManage) {
    unitActionItems.push({
      label: t("workspace_refresh_unit"),
      icon: "mdi:refresh",
      disabled: !unitAvailable,
      onSelect: () => {
        closeMenu();
        ctx.onRefreshUnit?.();
      },
    });
    if (ctx.payload.rooms.length > 1) {
      unitActionItems.push({
        label: t("workspace_copy_unit"),
        icon: "mdi:content-copy",
        disabled: !unitAvailable,
        onSelect: () => {
          closeMenu();
          ctx.onCopyUnit?.();
        },
      });
    }
  }

  const navActionItems: MenuItemOption[] = [];
  if (deviceUrl) {
    navActionItems.push({
      label: t("workspace_open_device"),
      icon: "mdi:devices",
      trailingIcon: "mdi:open-in-new",
      href: deviceUrl,
      onSelect: (ev: Event) => {
        closeMenu();
        handleSpaLinkClick(ev as MouseEvent, deviceUrl);
      },
    });
  }
  if (showOpenRoom && hubUnit?.room_path) {
    navActionItems.push({
      label: t("workspace_open_room"),
      icon: "mdi:door-open",
      trailingIcon: "mdi:open-in-new",
      onSelect: () => {
        closeMenu();
        navigateToLovelacePath(hubUnit.room_path, { host });
      },
    });
  }

  const menuItems: (MenuItemOption | "divider")[] = [
    ...unitActionItems,
    ...(unitActionItems.length > 0 && navActionItems.length > 0 ? (["divider"] as const) : []),
    ...navActionItems,
  ];
  if (ctx.canManage && ctx.payload.gateway) {
    if (menuItems.length > 0) {
      menuItems.push("divider");
    }
    menuItems.push({
      label: t("unit_unbind_btn"),
      icon: "mdi:link-variant-off",
      extraClass: "is-danger",
      disabled: ctx.unbindDisabled,
      onSelect: () => {
        closeMenu();
        ctx.onOpenUnbindModal({ name: room.name, slave: room.slave });
      },
    });
  }
  const roomMenuOpen = Boolean(ctx.roomMenuOpen && menuItems.length > 0);
  const triggerEl = host.shadowRoot?.querySelector<HTMLElement>(".ig-ws-room-menu-btn") ?? null;

  return html`
    <div class="ig-ws-detail-body">
      <div class="ig-ws-room-head">
        <div class="ig-ws-room-top">
          <div class="ig-ws-detail-head">
            <div class="ig-ws-room-title-row">
              <span class="ig-ws-crumb-room">${room.name}</span>
              <span class="ig-ws-crumb-sep" aria-hidden="true">›</span>
              <h3 class="ig-ws-detail-title">${pageTitle}</h3>
              <span class="mv-chip is-compact is-muted">${metaParts.join(" · ")}</span>
            </div>
            <p class="ig-ws-detail-desc">${t("workspace_room_subtitle")}</p>
          </div>
          ${
            menuItems.length > 0
              ? html`
                  <div class="mv-menu-anchor ig-ws-room-menu-anchor" data-menu="room-actions">
                    <button
                      type="button"
                      class="mv-btn-secondary ig-ws-room-menu-btn ${roomMenuOpen ? "is-active" : ""}"
                      aria-haspopup="menu"
                      aria-expanded=${roomMenuOpen ? "true" : "false"}
                      aria-label=${t("workspace_room_actions_aria")}
                      title=${t("workspace_room_actions_aria")}
                      @click=${() => ctx.onToggleRoomMenu?.()}
                    >
                      <ha-icon icon="mdi:dots-vertical" aria-hidden="true"></ha-icon>
                    </button>
                    ${renderMenuPanel({
                      open: roomMenuOpen,
                      items: menuItems,
                      ariaLabel: t("workspace_room_actions_aria"),
                      align: "end",
                      extraClass: "ig-ws-room-menu",
                      onClose: closeMenu,
                      restoreFocusTo: triggerEl,
                    })}
                  </div>
                `
              : nothing
          }
        </div>
      </div>

      <div class="ig-ws-tabpanel">
        ${
          resolvedSubpage === "schedule"
            ? html`
                <mv-embedded-card-host
                  .cardTag=${"meltem-schedule-card"}
                  .cardConfig=${scheduleConfig}
                  .hass=${hass}
                  .language=${ctx.lang}
                  @mv-embedded-dirty-change=${(ev: CustomEvent<EmbeddedDirtyChangeDetail>) =>
                    ctx.onEmbeddedDirtyChange?.(ev)}
                ></mv-embedded-card-host>
              `
            : html`
                <mv-embedded-card-host
                  .cardTag=${"meltem-unit-settings-card"}
                  .cardConfig=${unitSettingsConfig}
                  .hass=${hass}
                  .language=${ctx.lang}
                  @mv-embedded-dirty-change=${(ev: CustomEvent<EmbeddedDirtyChangeDetail>) =>
                    ctx.onEmbeddedDirtyChange?.(ev)}
                  @mv-copy-close=${() => ctx.onEmbeddedCopyClose?.()}
                ></mv-embedded-card-host>
              `
        }
      </div>
    </div>
  `;
}

export interface AdminRequiredCardOptions {
  readonly showHeader: boolean;
  readonly title: string;
  readonly message: string;
}

/** Render a calm administrator-required notice without exposing settings or a futile retry loop. */
export function renderAdminRequiredCard(opts: AdminRequiredCardOptions): TemplateResult {
  return html`
    <ha-card class="is-chrome-state">
      <div class="mv-stack">
        ${
          opts.showHeader
            ? html`
                <div class="mv-card-header">
                  <div class="mv-card-header-start">
                    <span class="mv-icon-badge is-primary" aria-hidden="true">
                      <ha-icon icon="mdi:cog-outline" aria-hidden="true"></ha-icon>
                    </span>
                    <h2 class="mv-card-title">${opts.title}</h2>
                  </div>
                </div>
              `
            : nothing
        }
        ${renderAlertRow({
          severity: "info",
          icon: "mdi:lock-outline",
          title: opts.message,
        })}
      </div>
    </ha-card>
  `;
}

function _renderDirtyGuardBar(
  ctx: SettingsWorkspaceRenderContext,
): TemplateResult | typeof nothing {
  const guard = ctx.pendingNavGuard;
  if (!guard) return nothing;
  const prompt = guard.unitName
    ? ctx.t("workspace_dirty_guard_prompt_unit", { unit: guard.unitName })
    : ctx.t("workspace_dirty_guard_prompt");
  const promptId = `${ctx.uid}-dirty-guard-prompt`;
  return html`
    <div
      class="mv-confirm-bar is-warn ig-ws-dirty-guard"
      role="region"
      aria-labelledby=${promptId}
    >
      <p id=${promptId} class="ig-ws-dirty-guard-text">${prompt}</p>
      <div class="mv-confirm-actions ig-ws-dirty-guard-actions">
        <button
          type="button"
          class="mv-btn-secondary ig-ws-dirty-stay"
          @click=${() => ctx.onCancelDirtyNav?.()}
        >
          ${ctx.t("workspace_dirty_guard_stay")}
        </button>
        <button
          type="button"
          class="mv-btn-primary ig-ws-dirty-discard"
          @click=${() => ctx.onConfirmDiscardNav?.()}
        >
          ${ctx.t("workspace_dirty_guard_discard")}
        </button>
      </div>
    </div>
  `;
}

export function renderSettingsWorkspace(ctx: SettingsWorkspaceRenderContext): TemplateResult {
  if (isUnauthorizedSettingsError(ctx.widgetError, ctx.hass)) {
    return renderAdminRequiredCard({
      showHeader: ctx.showHeader,
      title: ctx.t("workspace_title"),
      message: ctx.t("readonly_admin_hint"),
    });
  }
  const orderedRooms = orderedDraftRooms(ctx.payload, ctx.draft);
  const resolvedNode = resolveWorkspaceNode(ctx.activeNode, orderedRooms);
  const hubByKey = new Map<string, DeviceConfigHubUnitPayload>();
  for (const unit of ctx.hubPayload?.units ?? []) {
    hubByKey.set(unit.key, unit);
  }

  let activeRoom: IntegrationSettingsRoomPayload | null = null;
  let detailContent: TemplateResult;
  if (isIntegrationSectionNode(resolvedNode)) {
    detailContent = _renderIntegrationDetailPane(resolvedNode, ctx);
  } else if (resolvedNode === "hub") {
    detailContent = _renderHubDetailPane(ctx);
  } else {
    const roomKey = extractRoomKeyFromNode(resolvedNode);
    activeRoom = orderedRooms.find((r) => r.key === roomKey) ?? orderedRooms[0] ?? null;
    detailContent = activeRoom
      ? _renderRoomDetailPane(activeRoom, hubByKey.get(activeRoom.key), ctx)
      : _renderIntegrationDetailPane("dashboard", ctx);
  }

  return html`
    <ha-card class="ig-ws-card">
      ${_renderWorkspaceHeader(ctx, orderedRooms.length)}
      ${renderReloadBanner(ctx.holdingOver, ctx.t, true)}
      ${renderPostLoadErrorBanner(ctx.widgetError, ctx.tc("retry"), () => ctx.onRetryWidget())}
      ${_renderMobileNav(ctx, orderedRooms, activeRoom)}
      ${_renderDirtyGuardBar(ctx)}
      <div class="ig-ws-split">
        ${_renderTreeSidebar(ctx, orderedRooms, hubByKey)}
        <div class="ig-ws-main">${detailContent}</div>
      </div>
      ${renderSupportFooter(ctx.showSupportLinks, ctx.t, ctx.tc, true)}
      ${ctx.dialogs ?? nothing}
    </ha-card>
  `;
}
