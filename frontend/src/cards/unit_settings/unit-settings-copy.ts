/**
 * Pure template for the Copy-to-Other-Units panel of
 * `custom:meltem-unit-settings-card`.
 */

import { html, nothing, type TemplateResult } from "lit";

import type { CommonUiI18nKey } from "../../generated/i18n/common.ts";
import type { UnitSettingsCardI18nKey } from "../../generated/i18n/unit_settings.ts";
import { ownGet } from "../../shared/format.ts";
import type { UnitSettingsPayload } from "../../types.ts";
import { renderAlertRow } from "../chrome.ts";
import { availableCopyGroupOptions, hasLedSettings } from "./unit-settings-logic.ts";

const _COPY_GROUP_TITLES: Readonly<Record<string, UnitSettingsCardI18nKey>> = {
  keypad: "section_keypad_intensive",
  programs: "section_app_programs",
  cross_air: "section_cross_air",
  standby: "section_standby",
  two_sensor: "subgroup_two_sensor_voc",
};

function _copyGroupTitleKey(groupId: string, data: UnitSettingsPayload): UnitSettingsCardI18nKey {
  if (groupId === "standby" && hasLedSettings(data)) {
    return "section_standby_leds";
  }
  return ownGet(_COPY_GROUP_TITLES, groupId) ?? "section_keypad_intensive";
}

export interface UnitSettingsCopyPanelOptions {
  readonly panelId: string;
  readonly data: UnitSettingsPayload;
  readonly copyOpen: boolean;
  readonly copying: boolean;
  readonly cancelling: boolean;
  readonly hasUnsavedChanges: boolean;
  readonly copyTargets: ReadonlySet<string>;
  readonly copyGroupIds: ReadonlySet<string>;
  readonly copyDone: number;
  readonly copyTotal: number;
  readonly effectiveAvailable: boolean;
  readonly t: (
    key: UnitSettingsCardI18nKey,
    vars?: Readonly<Record<string, string | number>>,
  ) => string;
  readonly common: (key: CommonUiI18nKey) => string;
  readonly onClose: () => void;
  readonly onToggleSelectAll: () => void;
  readonly onToggleTarget: (key: string) => void;
  readonly onToggleGroup: (groupId: string) => void;
  readonly onCancelCopy: () => void;
  readonly onRunCopy: () => void;
}

export function renderUnitSettingsCopyPanel(
  opts: UnitSettingsCopyPanelOptions,
): TemplateResult | typeof nothing {
  const {
    data,
    copyOpen,
    copying,
    cancelling,
    hasUnsavedChanges,
    copyTargets,
    copyGroupIds,
    copyDone,
    copyTotal,
    effectiveAvailable,
    t,
    common,
  } = opts;
  if (!copyOpen || !data.can_manage || data.copy_targets.length === 0) return nothing;
  const groupOpts = availableCopyGroupOptions(data);
  const availableTargetKeys = data.copy_targets
    .filter((target) => target.available)
    .map((target) => target.key);
  const selectedTargetCount = availableTargetKeys.filter((k) => copyTargets.has(k)).length;
  const canApply =
    !hasUnsavedChanges &&
    selectedTargetCount > 0 &&
    (groupOpts.length === 0 || groupOpts.some((opt) => copyGroupIds.has(opt.id)));

  return html`
    <div id=${opts.panelId} class="us-copy-panel" role="region" aria-label=${t("copy_panel_title")}>
      <div class="us-copy-head">
        <span class="us-copy-title">${t("copy_panel_title")}</span>
        <button
          type="button"
          class="mv-icon-btn us-copy-close"
          aria-label=${common("close")}
          title=${common("close")}
          ?disabled=${copying}
          @click=${opts.onClose}
        >
          <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
        </button>
      </div>

      ${
        hasUnsavedChanges && !copying
          ? renderAlertRow({
              severity: "warning",
              icon: "mdi:content-save-alert-outline",
              title: t("copy_unsaved_warning"),
            })
          : nothing
      }

      <div class="us-copy-subhead">
        <span>${t("copy_select_targets")}</span>
        <button
          type="button"
          class="mv-chip us-copy-chip"
          ?disabled=${copying || availableTargetKeys.length === 0}
          @click=${opts.onToggleSelectAll}
        >
          ${t("copy_select_all")}
        </button>
      </div>

      <div class="us-copy-chips">
        ${data.copy_targets.map((target) => {
          const selected = copyTargets.has(target.key);
          const profileDiffers =
            Boolean(target.profile_label) &&
            Boolean(data.profile_label) &&
            target.profile_label !== data.profile_label;
          return html`
            <button
              type="button"
              class="mv-chip us-copy-chip ${selected ? "is-active" : ""}"
              data-copy-target=${target.key}
              aria-pressed=${selected ? "true" : "false"}
              title=${profileDiffers ? target.profile_label : nothing}
              ?disabled=${copying || !target.available}
              @click=${() => opts.onToggleTarget(target.key)}
            >
              ${selected ? html`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>` : nothing}
              <span>${target.name}</span>
              ${
                profileDiffers
                  ? html`<span class="us-copy-profile">${target.profile_label}</span>`
                  : nothing
              }
            </button>
          `;
        })}
      </div>

      ${
        groupOpts.length > 0
          ? html`
              <div class="us-copy-chips">
                ${groupOpts.map((opt) => {
                  const selected = copyGroupIds.has(opt.id);
                  const titleKey = _copyGroupTitleKey(opt.id, data);
                  return html`
                    <button
                      type="button"
                      class="mv-chip us-copy-chip ${selected ? "is-active" : ""}"
                      data-copy-group=${opt.id}
                      aria-pressed=${selected ? "true" : "false"}
                      ?disabled=${copying}
                      @click=${() => opts.onToggleGroup(opt.id)}
                    >
                      ${selected ? html`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>` : nothing}
                      <span>${t(titleKey)}</span>
                    </button>
                  `;
                })}
              </div>
            `
          : nothing
      }

      ${
        data.supports_humidity_control || data.supports_co2_control
          ? html`<p class="us-copy-note">${t("copy_sensor_curves_note")}</p>`
          : nothing
      }

      <div class="us-copy-foot">
        <span class="us-copy-progress" role="status" aria-live="polite">
          ${copying ? t("copy_progress", { done: copyDone, total: copyTotal }) : ""}
        </span>
        <span class="mv-confirm-actions">
          ${
            copying
              ? html`
                  <button
                    type="button"
                    class="mv-btn-secondary"
                    data-copy-cancel
                    ?disabled=${cancelling}
                    @click=${opts.onCancelCopy}
                  >
                    ${cancelling ? common("cancelling") : t("copy_cancel_btn")}
                  </button>
                `
              : html`
                  <button
                    type="button"
                    class="mv-btn-primary"
                    data-copy-apply
                    ?disabled=${!effectiveAvailable || !canApply}
                    @click=${opts.onRunCopy}
                  >
                    <ha-icon icon="mdi:content-copy" aria-hidden="true"></ha-icon>
                    <span>
                      ${t(selectedTargetCount === 1 ? "copy_apply_btn_one" : "copy_apply_btn", {
                        count: selectedTargetCount,
                      })}
                    </span>
                  </button>
                `
          }
        </span>
      </div>
    </div>
  `;
}
