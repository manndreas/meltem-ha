/**
 * Section renderers for `custom:meltem-integration-settings-card`.
 *
 * Keeps the 4 collapsible setting groups cleanly separated from card lifecycle
 * and WebSocket state management.
 */

import { html, nothing, type TemplateResult } from "lit";

import type { CommonUiI18nKey } from "../../generated/i18n/common.ts";
import type { IntegrationSettingsCardI18nKey } from "../../generated/i18n/integration_settings.ts";
import { formatDecimal, formatInteger, ownGet } from "../../shared/format.ts";
import type {
  DinInsulationLevelKind,
  FilterCheckModeKind,
  IntegrationSettingsPayload,
  RoomSortModeKind,
} from "../../types.ts";
import { canNavigateRoom, handleSpaLinkClick } from "../shared.ts";
import {
  type GatewayManagementRenderContext,
  renderGatewayManagementBlock,
} from "./integration-settings-gateway.ts";
import {
  FILTER_CHECK_MODES,
  type IntegrationSettingsDraft,
  type IntegrationSettingsSectionId,
  type IntegrationSettingsValidationError,
  orderedDraftRooms,
  previewDinTargets,
  previewNominalAirflow,
  previewTotalRoomVolume,
  ROOM_SORT_MODES,
  type TemperatureSensorOption,
} from "./integration-settings-logic.ts";

export interface IntegrationSettingsSectionContext {
  readonly uid: string;
  readonly lang: string;
  readonly payload: IntegrationSettingsPayload;
  readonly draft: IntegrationSettingsDraft;
  readonly canManage: boolean;
  readonly saving: boolean;
  readonly sensors: readonly TemperatureSensorOption[];
  readonly errors: readonly IntegrationSettingsValidationError[];
  readonly gatewayMgmt?: GatewayManagementRenderContext;
  readonly t: (
    key: IntegrationSettingsCardI18nKey,
    vars?: Readonly<Record<string, string | number>>,
  ) => string;
  readonly tc: (key: CommonUiI18nKey, vars?: Readonly<Record<string, string | number>>) => string;
  readonly onUpdateDraft: (
    updater: (prev: IntegrationSettingsDraft) => IntegrationSettingsDraft,
  ) => void;
  readonly onMoveRoom: (index: number, delta: -1 | 1) => void;
}

const _SORT_MODE_LABELS: Readonly<Record<RoomSortModeKind, IntegrationSettingsCardI18nKey>> = {
  floor_and_name: "sort_mode_floor_and_name",
  name: "sort_mode_name",
  slave: "sort_mode_slave",
  custom: "sort_mode_custom",
};

const _FILTER_MODE_LABELS: Readonly<Record<FilterCheckModeKind, IntegrationSettingsCardI18nKey>> = {
  off: "filter_mode_off",
  half_year: "filter_mode_half_year",
  custom: "filter_mode_custom",
};

export function sectionIcon(sectionId: IntegrationSettingsSectionId): string {
  switch (sectionId) {
    case "dashboard":
      return "mdi:view-dashboard-outline";
    case "physics":
      return "mdi:home-analytics";
    case "filters":
      return "mdi:air-filter";
    case "advanced":
      return "mdi:tune";
  }
}

export function sectionTitleKey(
  sectionId: IntegrationSettingsSectionId,
): IntegrationSettingsCardI18nKey {
  switch (sectionId) {
    case "dashboard":
      return "section_dashboard";
    case "physics":
      return "section_physics";
    case "filters":
      return "section_filters";
    case "advanced":
      return "section_advanced";
  }
}

export function renderSectionSummary(
  sectionId: IntegrationSettingsSectionId,
  ctx: IntegrationSettingsSectionContext,
): string {
  const { draft, payload, lang, t, tc } = ctx;
  switch (sectionId) {
    case "dashboard": {
      const modeLabel = t(_SORT_MODE_LABELS[draft.room_sort_mode]);
      if (!draft.show_sidebar_dashboard) {
        return t("summary_dashboard_no_sidebar", { mode: modeLabel });
      }
      const count = payload.rooms.length;
      const roomsText =
        count === 1
          ? tc("rooms_count_one")
          : tc("rooms_count", { count: formatInteger(count, lang) });
      return t("summary_dashboard", { mode: modeLabel, rooms: roomsText });
    }
    case "physics": {
      const areaTrim = draft.living_area_m2.trim();
      const previewNl = previewNominalAirflow(draft);
      const anyPlanner = [
        draft.planner_moisture_protection_m3h,
        draft.planner_reduced_m3h,
        draft.planner_nominal_m3h,
        draft.planner_intensive_m3h,
      ].some((val) => val.trim() !== "");
      if (areaTrim && previewNl !== null) {
        const parsedArea = Number(areaTrim.replace(",", "."));
        const areaStr = Number.isFinite(parsedArea)
          ? formatDecimal(parsedArea, parsedArea % 1 === 0 ? 0 : 1, lang)
          : areaTrim;
        return t("summary_physics_area_nl", {
          area: areaStr,
          nl: formatDecimal(previewNl, 1, lang),
        });
      }
      if (previewNl !== null) {
        return t("summary_physics_nl_only", { nl: formatDecimal(previewNl, 1, lang) });
      }
      if (anyPlanner) {
        return t("summary_physics_planner_only");
      }
      return t("summary_physics_not_configured");
    }
    case "filters": {
      const base =
        draft.filter_check_mode === "off"
          ? t("summary_filters_off")
          : draft.filter_check_mode === "half_year"
            ? t("summary_filters_half_year")
            : t("summary_filters_custom", { days: draft.filter_check_days.trim() || "182" });
      return draft.filter_heating_season_hint ? t("summary_filters_season_on", { base }) : base;
    }
    case "advanced": {
      const parsed = Number(draft.max_requests_per_second.replace(",", "."));
      const rateStr = Number.isFinite(parsed)
        ? formatDecimal(parsed, 1, lang)
        : draft.max_requests_per_second;
      return t("summary_advanced", { rate: rateStr });
    }
  }
}

export function formatValidationError(
  err: IntegrationSettingsValidationError,
  ctx: IntegrationSettingsSectionContext,
): string {
  const { t, payload, lang } = ctx;
  switch (err.kind) {
    case "living_area":
      return t("validation_living_area");
    case "planner_range":
      return t("validation_planner_range");
    case "planner_order":
      return t("validation_planner_order");
    case "room_volume":
      return t("validation_room_volume", { room: err.roomName ?? "" });
    case "filter_days":
      return t("validation_filter_days");
    case "request_rate":
      return t("validation_request_rate", {
        min: formatDecimal(payload.min_requests_per_second, 1, lang),
        max: formatDecimal(payload.max_requests_per_second_limit, 1, lang),
      });
  }
}

function _fieldError(
  ctx: IntegrationSettingsSectionContext,
  field: string,
): IntegrationSettingsValidationError | undefined {
  return ctx.errors.find((err) => err.field === field);
}

function _renderSensorOptions(
  currentValue: string,
  sensors: readonly TemperatureSensorOption[],
  ctx: IntegrationSettingsSectionContext,
): TemplateResult {
  const hasCurrent =
    currentValue !== "" && !sensors.some((option) => option.entityId === currentValue);
  return html`
    <option value="" ?selected=${currentValue === ""}>${ctx.t("sensor_none")}</option>
    ${
      hasCurrent
        ? html`
            <option value=${currentValue} selected>
              ${currentValue} ${ctx.t("sensor_unavailable_suffix")}
            </option>
          `
        : nothing
    }
    ${sensors.map(
      (sensor) => html`
        <option value=${sensor.entityId} ?selected=${currentValue === sensor.entityId}>
          ${sensor.label}
        </option>
      `,
    )}
  `;
}

function _renderDashboardSection(ctx: IntegrationSettingsSectionContext): TemplateResult {
  const { uid, draft, payload, canManage, saving, t } = ctx;
  const disabled = !canManage || saving;
  const previewRooms = orderedDraftRooms(payload, draft);

  return html`
    <fieldset class="ig-fieldset">
      <legend class="ig-legend">${t("sort_mode_label")}</legend>
      <div class="ig-segmented" role="group" aria-label=${t("sort_mode_label")}>
        ${ROOM_SORT_MODES.map(
          (mode) => html`
            <button
              type="button"
              class="mv-btn-secondary ig-seg-btn"
              aria-pressed=${draft.room_sort_mode === mode ? "true" : "false"}
              ?disabled=${disabled}
              @click=${() =>
                ctx.onUpdateDraft((prev) => ({
                  ...prev,
                  room_sort_mode: mode,
                  room_order:
                    mode === "custom" ? previewRooms.map((room) => room.key) : prev.room_order,
                }))}
            >
              ${t(_SORT_MODE_LABELS[mode])}
            </button>
          `,
        )}
      </div>
      <p class="ig-hint">${t("sort_mode_hint")}</p>
    </fieldset>

    ${
      previewRooms.length > 0
        ? html`
            <div class="ig-field">
              <span class="ig-subheading" id="${uid}-order-heading">
                ${t("room_order_list_label")}
              </span>
              <ol class="ig-room-order-list" aria-labelledby="${uid}-order-heading">
                ${previewRooms.map(
                  (room, idx) => html`
                    <li class="ig-room-order-item">
                      <div class="ig-room-order-info">
                        <span class="ig-order-index" aria-hidden="true">${idx + 1}</span>
                        <span class="ig-room-name">${room.name}</span>
                        ${
                          room.floor_name
                            ? html`<span class="mv-chip ig-room-meta">${room.floor_name}</span>`
                            : nothing
                        }
                        <span class="ig-room-meta">#${room.slave}</span>
                      </div>
                      ${
                        canManage && previewRooms.length > 1
                          ? html`
                              <div class="ig-order-actions">
                                <button
                                  type="button"
                                  class="mv-btn-secondary ig-move-btn"
                                  aria-label=${t("move_up_aria", { room: room.name })}
                                  ?disabled=${saving || idx === 0}
                                  @click=${() => ctx.onMoveRoom(idx, -1)}
                                >
                                  <ha-icon icon="mdi:chevron-up" aria-hidden="true"></ha-icon>
                                </button>
                                <button
                                  type="button"
                                  class="mv-btn-secondary ig-move-btn"
                                  aria-label=${t("move_down_aria", { room: room.name })}
                                  ?disabled=${saving || idx === previewRooms.length - 1}
                                  @click=${() => ctx.onMoveRoom(idx, 1)}
                                >
                                  <ha-icon icon="mdi:chevron-down" aria-hidden="true"></ha-icon>
                                </button>
                              </div>
                            `
                          : nothing
                      }
                    </li>
                  `,
                )}
              </ol>
            </div>
          `
        : nothing
    }

    <div class="ig-switch-row">
      <div class="ig-switch-copy">
        <span class="ig-label" id="${uid}-sidebar-label">${t("show_sidebar_label")}</span>
        <p class="ig-hint" id="${uid}-sidebar-desc">${t("show_sidebar_desc")}</p>
      </div>
      <button
        type="button"
        role="switch"
        class="mv-switch ${draft.show_sidebar_dashboard ? "is-checked" : ""}"
        aria-checked=${draft.show_sidebar_dashboard ? "true" : "false"}
        aria-labelledby="${uid}-sidebar-label"
        aria-describedby="${uid}-sidebar-desc"
        ?disabled=${disabled}
        @click=${() =>
          ctx.onUpdateDraft((prev) => ({
            ...prev,
            show_sidebar_dashboard: !prev.show_sidebar_dashboard,
          }))}
      >
        <span class="mv-switch-thumb"></span>
      </button>
    </div>
  `;
}

function _renderPhysicsSection(ctx: IntegrationSettingsSectionContext): TemplateResult {
  const { uid, lang, draft, payload, canManage, saving, sensors, t } = ctx;
  const disabled = !canManage || saving;
  const areaErr = _fieldError(ctx, "living_area_m2");
  const orderErr = _fieldError(ctx, "planner_order");
  const plannerErrors = ctx.errors.filter(
    (err) => err.kind === "planner_range" || err.kind === "planner_order",
  );
  const hasPlannerValue = [
    draft.planner_moisture_protection_m3h,
    draft.planner_reduced_m3h,
    draft.planner_nominal_m3h,
    draft.planner_intensive_m3h,
  ].some((v) => v.trim() !== "");
  const previewRooms = orderedDraftRooms(payload, draft);
  const anyHumiditySensor = previewRooms.some((room) => room.has_humidity_sensor);
  const dinPreview = previewDinTargets(draft);
  const volumeSummary = previewTotalRoomVolume(previewRooms, draft);

  const plannerSpecs: ReadonlyArray<{
    readonly field:
      | "planner_moisture_protection_m3h"
      | "planner_reduced_m3h"
      | "planner_nominal_m3h"
      | "planner_intensive_m3h";
    readonly labelKey: IntegrationSettingsCardI18nKey;
  }> = [
    { field: "planner_moisture_protection_m3h", labelKey: "planner_fl" },
    { field: "planner_reduced_m3h", labelKey: "planner_rl" },
    { field: "planner_nominal_m3h", labelKey: "planner_nl" },
    { field: "planner_intensive_m3h", labelKey: "planner_il" },
  ];

  return html`
    <div class="ig-field-grid">
      <div class="ig-field ig-field-row">
        <div class="ig-field-copy">
          <label class="ig-label" for="${uid}-living-area">${t("living_area_label")}</label>
          <p class="ig-hint" id="${uid}-living-area-hint">${t("living_area_hint")}</p>
          ${
            areaErr
              ? html`<p class="ig-error-text" id="${uid}-living-area-err">
                  ${formatValidationError(areaErr, ctx)}
                </p>`
              : nothing
          }
        </div>
        <div class="ig-field-control">
          <div class="ig-input-wrap">
            <input
              id="${uid}-living-area"
              name="living_area_m2"
              type="text"
              inputmode="decimal"
              class="ig-input ig-input-compact"
              .value=${draft.living_area_m2}
              placeholder=${t("living_area_placeholder")}
              aria-invalid=${areaErr ? "true" : "false"}
              aria-describedby="${uid}-living-area-hint${areaErr ? ` ${uid}-living-area-err` : ""}"
              ?disabled=${disabled}
              @input=${(ev: Event) => {
                const value = (ev.target as HTMLInputElement).value;
                ctx.onUpdateDraft((prev) => ({ ...prev, living_area_m2: value }));
              }}
            />
            <span class="ig-unit" aria-hidden="true">m²</span>
          </div>
        </div>
      </div>

      <div class="ig-field ig-field-row">
        <div class="ig-field-copy">
          <label class="ig-label" for="${uid}-insulation">${t("insulation_label")}</label>
        </div>
        <div class="ig-field-control">
          <select
            id="${uid}-insulation"
            name="din_insulation_level"
            class="ig-select"
            ?disabled=${disabled}
            @change=${(ev: Event) => {
              const val = (ev.target as HTMLSelectElement).value as DinInsulationLevelKind;
              ctx.onUpdateDraft((prev) => ({
                ...prev,
                din_insulation_level: val === "low" ? "low" : "high",
              }));
            }}
          >
            <option value="high" ?selected=${draft.din_insulation_level === "high"}>
              ${t("insulation_high")}
            </option>
            <option value="low" ?selected=${draft.din_insulation_level === "low"}>
              ${t("insulation_low")}
            </option>
          </select>
        </div>
      </div>
    </div>

    ${
      dinPreview
        ? html`
            <div class="ig-din-preview">
              <span class="ig-din-preview-label">${t("din_preview_label")}</span>
              <span class="ig-din-preview-values">
                ${t("din_preview_values", {
                  fl: formatInteger(dinPreview.fl, lang),
                  rl: formatInteger(dinPreview.rl, lang),
                  nl: formatInteger(dinPreview.nl, lang),
                  il: formatInteger(dinPreview.il, lang),
                })}
              </span>
            </div>
          `
        : nothing
    }

    <details
      class="ig-planner-disclosure"
      ?open=${hasPlannerValue || plannerErrors.length > 0}
    >
      <summary class="ig-planner-summary">
        <span>${t("planner_toggle")}</span>
        <ha-icon icon="mdi:chevron-down" aria-hidden="true"></ha-icon>
      </summary>
      <div class="ig-planner-body">
        <div class="ig-planner-grid">
          ${plannerSpecs.map((spec) => {
            const fieldErr = _fieldError(ctx, spec.field);
            return html`
              <div class="ig-field ig-field-row">
                <div class="ig-field-copy">
                  <label class="ig-label" for="${uid}-${spec.field}">${t(spec.labelKey)}</label>
                </div>
                <div class="ig-field-control">
                  <div class="ig-input-wrap">
                    <input
                      id="${uid}-${spec.field}"
                      name=${spec.field}
                      type="text"
                      inputmode="decimal"
                      class="ig-input ig-input-compact"
                      .value=${draft[spec.field]}
                      placeholder=${t("planner_placeholder")}
                      aria-invalid=${fieldErr || orderErr ? "true" : "false"}
                      ?disabled=${disabled}
                      @input=${(ev: Event) => {
                        const value = (ev.target as HTMLInputElement).value;
                        ctx.onUpdateDraft((prev) => ({ ...prev, [spec.field]: value }));
                      }}
                    />
                    <span class="ig-unit" aria-hidden="true">m³/h</span>
                  </div>
                </div>
              </div>
            `;
          })}
        </div>
        ${
          plannerErrors.length > 0
            ? html`
                <p class="ig-error-text">
                  ${formatValidationError(plannerErrors[0], ctx)}
                </p>
              `
            : nothing
        }
      </div>
    </details>

    <div class="ig-field ig-field-row">
      <div class="ig-field-copy">
        <label class="ig-label" for="${uid}-outdoor-sensor">${t("outdoor_sensor_label")}</label>
        <p class="ig-hint" id="${uid}-outdoor-sensor-hint">${t("outdoor_sensor_hint")}</p>
      </div>
      <div class="ig-field-control">
        <select
          id="${uid}-outdoor-sensor"
          name="outdoor_temperature_entity"
          class="ig-select"
          aria-describedby="${uid}-outdoor-sensor-hint"
          ?disabled=${disabled}
          @change=${(ev: Event) => {
            const value = (ev.target as HTMLSelectElement).value;
            ctx.onUpdateDraft((prev) => ({ ...prev, outdoor_temperature_entity: value }));
          }}
        >
          ${_renderSensorOptions(draft.outdoor_temperature_entity, sensors, ctx)}
        </select>
      </div>
    </div>

    ${
      previewRooms.length > 0
        ? html`
            <div class="ig-field">
              <div class="ig-subheading-row">
                <span class="ig-subheading">
                  ${t(
                    anyHumiditySensor
                      ? "rooms_physics_heading"
                      : "rooms_physics_heading_volumes_only",
                  )}
                </span>
                ${
                  volumeSummary
                    ? html`
                        <span class="ig-volume-total">
                          ${t("rooms_volume_total", {
                            volume:
                              volumeSummary.totalM3 % 1 === 0
                                ? formatInteger(volumeSummary.totalM3, lang)
                                : formatDecimal(volumeSummary.totalM3, 1, lang),
                            configured: formatInteger(volumeSummary.configured, lang),
                            total: formatInteger(volumeSummary.total, lang),
                          })}
                        </span>
                      `
                    : nothing
                }
              </div>
              <div class="ig-room-physics-list">
                ${previewRooms.map((room) => {
                  const volRaw = ownGet(draft.room_volumes_m3, room.key) ?? "";
                  const volErr = _fieldError(ctx, `room_volume_${room.key}`);
                  const surfRaw = ownGet(draft.surface_temperature_entities, room.key) ?? "";
                  return html`
                    <div class="ig-room-physics-row ${anyHumiditySensor ? "" : "is-volumes-only"}">
                      <div class="ig-room-physics-name">
                        <span class="ig-room-name">${room.name}</span>
                        ${
                          room.floor_name
                            ? html`<span class="ig-room-meta">${room.floor_name}</span>`
                            : nothing
                        }
                      </div>
                      <div class="ig-room-physics-cell">
                        <label class="ig-inline-cell-label" for="${uid}-vol-${room.key}">
                          ${t("room_volume_label")}
                        </label>
                        <div class="ig-input-wrap">
                          <input
                            id="${uid}-vol-${room.key}"
                            name="volume_${room.key}"
                            type="text"
                            inputmode="decimal"
                            class="ig-input"
                            .value=${volRaw}
                            placeholder=${t("room_volume_placeholder")}
                            aria-label=${t("room_volume_aria", { room: room.name })}
                            aria-invalid=${volErr ? "true" : "false"}
                            ?disabled=${disabled}
                            @input=${(ev: Event) => {
                              const value = (ev.target as HTMLInputElement).value;
                              ctx.onUpdateDraft((prev) => ({
                                ...prev,
                                room_volumes_m3: { ...prev.room_volumes_m3, [room.key]: value },
                              }));
                            }}
                          />
                          <span class="ig-unit" aria-hidden="true">m³</span>
                        </div>
                        ${
                          volErr
                            ? html`<p class="ig-error-text">${formatValidationError(volErr, ctx)}</p>`
                            : nothing
                        }
                      </div>
                      ${
                        anyHumiditySensor
                          ? html`
                              <div class="ig-room-physics-cell">
                                ${
                                  room.has_humidity_sensor
                                    ? html`
                                        <label
                                          class="ig-inline-cell-label"
                                          for="${uid}-surf-${room.key}"
                                        >
                                          ${t("room_surface_label")}
                                        </label>
                                        <select
                                          id="${uid}-surf-${room.key}"
                                          name="surface_${room.key}"
                                          class="ig-select"
                                          aria-label=${t("room_surface_aria", { room: room.name })}
                                          ?disabled=${disabled}
                                          @change=${(ev: Event) => {
                                            const value = (ev.target as HTMLSelectElement).value;
                                            ctx.onUpdateDraft((prev) => ({
                                              ...prev,
                                              surface_temperature_entities: {
                                                ...prev.surface_temperature_entities,
                                                [room.key]: value,
                                              },
                                            }));
                                          }}
                                        >
                                          ${_renderSensorOptions(surfRaw, sensors, ctx)}
                                        </select>
                                      `
                                    : nothing
                                }
                              </div>
                            `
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
  `;
}

function _renderFiltersSection(ctx: IntegrationSettingsSectionContext): TemplateResult {
  const { uid, draft, canManage, saving, t } = ctx;
  const disabled = !canManage || saving;
  const daysErr = _fieldError(ctx, "filter_check_days");

  return html`
    <div class="ig-field ig-field-row">
      <div class="ig-field-copy">
        <span class="ig-label" id="${uid}-filter-mode-label">${t("filter_mode_label")}</span>
        <p class="ig-hint" id="${uid}-filter-mode-hint">${t("filter_mode_hint")}</p>
      </div>
      <div class="ig-field-control">
        <div
          class="ig-segmented"
          role="group"
          aria-labelledby="${uid}-filter-mode-label"
          aria-describedby="${uid}-filter-mode-hint"
        >
          ${FILTER_CHECK_MODES.map(
            (mode) => html`
              <button
                type="button"
                class="mv-btn-secondary ig-seg-btn"
                aria-pressed=${draft.filter_check_mode === mode ? "true" : "false"}
                ?disabled=${disabled}
                @click=${() =>
                  ctx.onUpdateDraft((prev) => ({
                    ...prev,
                    filter_check_mode: mode,
                  }))}
              >
                ${t(_FILTER_MODE_LABELS[mode])}
              </button>
            `,
          )}
        </div>
      </div>
    </div>

    ${
      draft.filter_check_mode === "custom"
        ? html`
            <div class="ig-field ig-field-row">
              <div class="ig-field-copy">
                <label class="ig-label" for="${uid}-filter-days">${t("filter_days_label")}</label>
                <p class="ig-hint" id="${uid}-filter-days-hint">${t("filter_days_hint")}</p>
                ${
                  daysErr
                    ? html`<p class="ig-error-text" id="${uid}-filter-days-err">
                        ${formatValidationError(daysErr, ctx)}
                      </p>`
                    : nothing
                }
              </div>
              <div class="ig-field-control">
                <div class="ig-input-wrap">
                  <input
                    id="${uid}-filter-days"
                    name="filter_check_days"
                    type="text"
                    inputmode="numeric"
                    class="ig-input ig-input-compact"
                    .value=${draft.filter_check_days}
                    aria-invalid=${daysErr ? "true" : "false"}
                    aria-describedby="${uid}-filter-days-hint${daysErr ? ` ${uid}-filter-days-err` : ""}"
                    ?disabled=${disabled}
                    @input=${(ev: Event) => {
                      const value = (ev.target as HTMLInputElement).value;
                      ctx.onUpdateDraft((prev) => ({ ...prev, filter_check_days: value }));
                    }}
                  />
                  <span class="ig-unit" aria-hidden="true">d</span>
                </div>
              </div>
            </div>
          `
        : nothing
    }

    <div class="ig-switch-row">
      <div class="ig-switch-copy">
        <span class="ig-label" id="${uid}-season-label">${t("filter_season_label")}</span>
        <p class="ig-hint" id="${uid}-season-desc">${t("filter_season_desc")}</p>
      </div>
      <button
        type="button"
        role="switch"
        class="mv-switch ${draft.filter_heating_season_hint ? "is-checked" : ""}"
        aria-checked=${draft.filter_heating_season_hint ? "true" : "false"}
        aria-labelledby="${uid}-season-label"
        aria-describedby="${uid}-season-desc"
        ?disabled=${disabled}
        @click=${() =>
          ctx.onUpdateDraft((prev) => ({
            ...prev,
            filter_heating_season_hint: !prev.filter_heating_season_hint,
          }))}
      >
        <span class="mv-switch-thumb"></span>
      </button>
    </div>
  `;
}

/** Return a trimmed root-relative internal path (`/…`), or `null` when missing or unsafe. */
export function safeInternalUrl(url: string | null | undefined): string | null {
  return canNavigateRoom(url, false) ? url.trim() : null;
}

function _renderAdvancedSection(ctx: IntegrationSettingsSectionContext): TemplateResult {
  const { uid, draft, payload, lang, canManage, saving, t } = ctx;
  const disabled = !canManage || saving;
  const rateErr = _fieldError(ctx, "max_requests_per_second");
  const gwBlock = ctx.gatewayMgmt ? renderGatewayManagementBlock(ctx.gatewayMgmt) : nothing;
  const gwDeviceUrl = safeInternalUrl(payload.gateway_device_url);
  const integrationUrl = safeInternalUrl(payload.integration_url);

  return html`
    ${gwBlock}

    <div class="ig-field ig-field-row ${gwBlock !== nothing ? "ig-advanced-rate-row" : ""}">
      <div class="ig-field-copy">
        <label class="ig-label" for="${uid}-request-rate">${t("request_rate_label")}</label>
        <p class="ig-hint" id="${uid}-rate-hint">
          ${t("request_rate_hint", {
            min: formatDecimal(payload.min_requests_per_second, 1, lang),
            max: formatDecimal(payload.max_requests_per_second_limit, 1, lang),
          })}
        </p>
        ${
          rateErr
            ? html`<p class="ig-error-text" id="${uid}-rate-err">
                ${formatValidationError(rateErr, ctx)}
              </p>`
            : nothing
        }
      </div>
      <div class="ig-field-control">
        <div class="ig-input-wrap">
          <input
            id="${uid}-request-rate"
            name="max_requests_per_second"
            type="text"
            inputmode="decimal"
            class="ig-input ig-input-compact"
            .value=${draft.max_requests_per_second}
            aria-invalid=${rateErr ? "true" : "false"}
            aria-describedby="${uid}-rate-hint${rateErr ? ` ${uid}-rate-err` : ""}"
            ?disabled=${disabled}
            @input=${(ev: Event) => {
              const value = (ev.target as HTMLInputElement).value;
              ctx.onUpdateDraft((prev) => ({ ...prev, max_requests_per_second: value }));
            }}
          />
          <span class="ig-unit" aria-hidden="true">${t("request_rate_unit")}</span>
        </div>
      </div>
    </div>

    ${
      gwDeviceUrl
        ? html`
            <div class="ig-link-row">
              <div class="ig-switch-copy">
                <span class="ig-label">${t("gateway_device_label")}</span>
                <p class="ig-hint">${t("gateway_device_desc")}</p>
              </div>
              <a
                class="mv-btn-secondary ig-link-btn"
                href=${gwDeviceUrl}
                @click=${(ev: MouseEvent) => handleSpaLinkClick(ev, gwDeviceUrl)}
              >
                <ha-icon icon="mdi:router-wireless-settings" aria-hidden="true"></ha-icon>
                <span>${t("gateway_device_btn")}</span>
              </a>
            </div>
          `
        : nothing
    }

    ${
      integrationUrl
        ? html`
            <div class="ig-link-row">
              <div class="ig-switch-copy">
                <span class="ig-label">${t("rescan_label")}</span>
                <p class="ig-hint">${t("rescan_desc")}</p>
              </div>
              <a
                class="mv-btn-secondary ig-link-btn"
                href=${integrationUrl}
                @click=${(ev: MouseEvent) => handleSpaLinkClick(ev, integrationUrl)}
              >
                <ha-icon icon="mdi:cog-sync-outline" aria-hidden="true"></ha-icon>
                <span>${t("rescan_btn")}</span>
              </a>
            </div>
          `
        : nothing
    }
  `;
}

export function renderIntegrationSettingsSectionBody(
  sectionId: IntegrationSettingsSectionId,
  ctx: IntegrationSettingsSectionContext,
): TemplateResult {
  switch (sectionId) {
    case "dashboard":
      return _renderDashboardSection(ctx);
    case "physics":
      return _renderPhysicsSection(ctx);
    case "filters":
      return _renderFiltersSection(ctx);
    case "advanced":
      return _renderAdvancedSection(ctx);
  }
}
