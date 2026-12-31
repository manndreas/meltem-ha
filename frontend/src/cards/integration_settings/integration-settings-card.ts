/**
 * Integration & Dashboard Settings Card (`custom:meltem-integration-settings-card`).
 *
 * Centralizes all runtime integration options inside the top-level Settings tab
 * using the same flat hairline Material 3 disclosure pattern as Unit Settings:
 * 1. Dashboard & Room Order (Floor & Name, Alphabetical, Modbus ID, Custom ▲/▼, Sidebar toggle)
 * 2. DIN 1946-6 & Building Physics (living area, insulation, planner overrides,
 *    external outdoor sensor, per-room volumes & cold-surface sensors)
 * 3. Filter Maintenance (half-year / custom reminder threshold, heating-season hint)
 * 4. Advanced & Gateway (Modbus request rate + HA integration options link for rescans)
 */

import { html, nothing, type TemplateResult } from "lit";

import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
import {
  INTEGRATION_SETTINGS_CARD_I18N,
  type IntegrationSettingsCardI18nKey,
} from "../../generated/i18n/integration_settings.ts";
import { loadDisclosureOpen, saveDisclosureOpen } from "../../shared/disclosure_state.ts";
import { WS_COMMANDS } from "../../shared/ws_commands.ts";
import { MV_SWITCH_STYLES } from "../../styles/card_patterns.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_DISCLOSURE_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import { showToast } from "../../toast.ts";
import type {
  HassWebSocketMessage,
  IntegrationSettingsPayload,
  SetIntegrationSettingsResponsePayload,
} from "../../types.ts";
import {
  type ConfigResetAction,
  cleanConfigString,
  cleanOptionalBoolean,
  MeltemWidgetCard,
} from "../base_card.ts";
import {
  renderActionErrorBox,
  renderAlertRow,
  renderCardChromeState,
  renderCardHeader,
  renderLiveRegion,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta } from "../meta.ts";
import { resolveCardLang, tCard } from "../shared.ts";
import {
  buildSettingsPatch,
  computeDraftChanges,
  draftFromPayload,
  INTEGRATION_SETTINGS_SECTIONS,
  type IntegrationSettingsCardConfig,
  type IntegrationSettingsDraft,
  type IntegrationSettingsSectionId,
  listTemperatureSensors,
  moveRoomOrderItem,
  orderedDraftRooms,
  validateIntegrationSettingsDraft,
} from "./integration-settings-logic.ts";
import {
  type IntegrationSettingsSectionContext,
  renderIntegrationSettingsSectionBody,
  renderSectionSummary,
  sectionIcon,
  sectionTitleKey,
} from "./integration-settings-sections.ts";
import { INTEGRATION_SETTINGS_STYLES } from "./integration-settings-styles.ts";

let _instanceCounter = 0;

function _disclosureKey(sectionId: IntegrationSettingsSectionId): string {
  return `integration_settings:${sectionId}`;
}

function _initialExpandedSections(host?: Node | null): ReadonlySet<IntegrationSettingsSectionId> {
  const expanded = new Set<IntegrationSettingsSectionId>();
  for (const sectionId of INTEGRATION_SETTINGS_SECTIONS) {
    if (loadDisclosureOpen(_disclosureKey(sectionId), host) === true) {
      expanded.add(sectionId);
    }
  }
  return expanded;
}

export class MeltemIntegrationSettingsCard extends MeltemWidgetCard<
  IntegrationSettingsCardConfig,
  IntegrationSettingsPayload
> {
  protected static override _meta = cardMeta("meltem-integration-settings-card");

  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_CHIP_STYLES,
    MV_DISCLOSURE_STYLES,
    MV_SWITCH_STYLES,
    INTEGRATION_SETTINGS_STYLES,
  ];

  static override properties = {
    _draft: { state: true },
    _expandedSections: { state: true },
    _saving: { state: true },
    _actionError: { state: true },
    _reloadRecommended: { state: true },
  };

  private readonly _uid = `ig${++_instanceCounter}`;
  private _saveGen = 0;
  private _lastPayload: IntegrationSettingsPayload | null = null;

  declare private _draft: IntegrationSettingsDraft | null;
  declare private _expandedSections: ReadonlySet<IntegrationSettingsSectionId>;
  declare private _saving: boolean;
  declare private _actionError: string | null;
  declare private _reloadRecommended: boolean;

  constructor() {
    super({
      subscribeType: WS_COMMANDS.subscribeIntegrationSettings,
      fallbackType: WS_COMMANDS.integrationSettings,
      initialConfig: {},
    });
    this._draft = null;
    this._expandedSections = new Set();
    this._saving = false;
    this._actionError = null;
    this._reloadRecommended = false;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this._expandedSections = _initialExpandedSections(this);
  }

  protected override _normalizeConfig(raw: Record<string, unknown>): IntegrationSettingsCardConfig {
    return {
      type: cleanConfigString(raw.type),
      entry_id: cleanConfigString(raw.entry_id),
      show_header: cleanOptionalBoolean(raw.show_header),
      language: cleanConfigString(raw.language),
    };
  }

  protected override _configResetAction(
    prevConfig: IntegrationSettingsCardConfig,
    nextConfig: IntegrationSettingsCardConfig,
    hadConfig: boolean,
  ): ConfigResetAction {
    if (prevConfig.entry_id !== nextConfig.entry_id) {
      return "clear";
    }
    return super._configResetAction(prevConfig, nextConfig, hadConfig);
  }

  protected override _onConfigChanged(
    prevConfig: IntegrationSettingsCardConfig,
    nextConfig: IntegrationSettingsCardConfig,
  ): void {
    if (prevConfig.entry_id !== nextConfig.entry_id) {
      this._draft = null;
      this._lastPayload = null;
      this._actionError = null;
      this._reloadRecommended = false;
    }
  }

  protected override _wsParams(): Record<string, unknown> {
    const params: Record<string, unknown> = {
      language: resolveCardLang(this._widget.hass, this._config.language),
    };
    if (this._config.entry_id) params.entry_id = this._config.entry_id;
    return params;
  }

  protected override _onPayload(payload: IntegrationSettingsPayload): void {
    const prevData = this._lastPayload;
    this._lastPayload = payload;
    if (!payload.found) {
      this._draft = null;
      return;
    }
    // Keep active user edits intact across background pushes; initialize or refresh when clean.
    if (this._draft === null || !prevData?.found) {
      this._draft = draftFromPayload(payload);
      return;
    }
    const { count } = computeDraftChanges(prevData, this._draft);
    if (count === 0) {
      this._draft = draftFromPayload(payload);
    }
  }

  private _t(
    key: IntegrationSettingsCardI18nKey,
    vars?: Readonly<Record<string, string | number>>,
  ): string {
    return tCard(INTEGRATION_SETTINGS_CARD_I18N, this._lang(), key, vars);
  }

  private _tc(key: CommonUiI18nKey, vars?: Readonly<Record<string, string | number>>): string {
    return tCard(COMMON_UI_I18N, this._lang(), key, vars);
  }

  private _toggleSection(sectionId: IntegrationSettingsSectionId): void {
    const next = new Set(this._expandedSections);
    const willOpen = !next.has(sectionId);
    if (willOpen) {
      next.add(sectionId);
    } else {
      next.delete(sectionId);
    }
    saveDisclosureOpen(_disclosureKey(sectionId), willOpen, this);
    this._expandedSections = next;
  }

  private _toggleAllSections(): void {
    const allOpen = INTEGRATION_SETTINGS_SECTIONS.every((id) => this._expandedSections.has(id));
    const next = new Set<IntegrationSettingsSectionId>();
    for (const sectionId of INTEGRATION_SETTINGS_SECTIONS) {
      saveDisclosureOpen(_disclosureKey(sectionId), !allOpen, this);
      if (!allOpen) next.add(sectionId);
    }
    this._expandedSections = next;
  }

  private _updateDraft(
    updater: (prev: IntegrationSettingsDraft) => IntegrationSettingsDraft,
  ): void {
    const data = this._widget.data;
    if (!data?.found) return;
    const base = this._draft ?? draftFromPayload(data);
    this._draft = updater(base);
    this._actionError = null;
  }

  private _moveRoom(index: number, delta: -1 | 1): void {
    const data = this._widget.data;
    if (!data?.found) return;
    const current = this._draft ?? draftFromPayload(data);
    const visibleKeys = orderedDraftRooms(data, current).map((room) => room.key);
    const nextOrder = moveRoomOrderItem(visibleKeys, index, delta);
    this._draft = {
      ...current,
      room_sort_mode: "custom",
      room_order: nextOrder,
    };
    this._actionError = null;
  }

  private _discardChanges(): void {
    const data = this._widget.data;
    if (!data?.found) return;
    this._draft = draftFromPayload(data);
    this._actionError = null;
  }

  private async _onSubmit(ev: Event): Promise<void> {
    ev.preventDefault();
    await this._saveChanges();
  }

  private async _saveChanges(): Promise<void> {
    const data = this._widget.data;
    const hass = this._widget.hass;
    if (!data?.found || !data.can_manage || !hass || this._saving) return;

    const draft = this._draft ?? draftFromPayload(data);
    const errors = validateIntegrationSettingsDraft(data, draft);
    if (errors.length > 0) {
      const nextExpanded = new Set(this._expandedSections);
      for (const err of errors) {
        nextExpanded.add(err.section);
      }
      this._expandedSections = nextExpanded;
      return;
    }

    const patch = buildSettingsPatch(data, draft);
    if (Object.keys(patch).length === 0) {
      showToast(this._t("toast_no_changes"), { host: this, lang: this._lang() });
      return;
    }

    const gen = ++this._saveGen;
    this._saving = true;
    this._actionError = null;
    try {
      const msg: HassWebSocketMessage = {
        type: WS_COMMANDS.setIntegrationSettings,
        settings: patch,
        language: this._lang(),
      };
      if (data.entry_id) msg.entry_id = data.entry_id;
      const response = await hass.callWS<SetIntegrationSettingsResponsePayload>(msg);
      if (!this.isConnected || gen !== this._saveGen) return;
      this._lastPayload = response.settings;
      this._draft = draftFromPayload(response.settings);
      if (response.dashboard_reload_recommended) {
        this._reloadRecommended = true;
      }
      showToast(this._t("toast_saved"), { host: this, kind: "success", lang: this._lang() });
      this._widget.refresh();
    } catch (err: unknown) {
      if (!this.isConnected || gen !== this._saveGen) return;
      this._actionError = extractHaErrorMessage(err, undefined, this._lang());
    } finally {
      if (gen === this._saveGen) {
        this._saving = false;
      }
    }
  }

  private _reloadPage(): void {
    globalThis.location?.reload?.();
  }

  protected override render(): TemplateResult {
    const lang = this._lang();
    const showHeader = this._config.show_header !== false;
    const data = this._widget.data;
    const chrome = renderCardChromeState({
      loading: this._widget.loading,
      hasData: Boolean(data?.found),
      error: this._widget.error,
      lang,
      skeletonHeights: [36, 52, 52, 52],
      emptyMessage: data && !data.found ? this._tc("no_units") : null,
      onRetry: () => this._widget.refresh(),
    });
    if (chrome) return chrome;

    const resolvedData = data as IntegrationSettingsPayload;
    const draft = this._draft ?? draftFromPayload(resolvedData);
    const errors = validateIntegrationSettingsDraft(resolvedData, draft);
    const { dirtySections, count: dirtyCount } = computeDraftChanges(resolvedData, draft);
    const sensors = listTemperatureSensors(this._widget.hass);
    const allExpanded = INTEGRATION_SETTINGS_SECTIONS.every((id) => this._expandedSections.has(id));

    const ctx: IntegrationSettingsSectionContext = {
      uid: this._uid,
      lang,
      payload: resolvedData,
      draft,
      canManage: resolvedData.can_manage,
      saving: this._saving,
      sensors,
      errors,
      t: (key, vars) => this._t(key, vars),
      tc: (key, vars) => this._tc(key, vars),
      onUpdateDraft: (updater) => this._updateDraft(updater),
      onMoveRoom: (idx, delta) => this._moveRoom(idx, delta),
    };

    const headerActions = html`
      <div class="ig-header-actions">
        <button
          type="button"
          class="mv-btn-secondary ig-toolbar-btn"
          aria-expanded=${allExpanded ? "true" : "false"}
          @click=${() => this._toggleAllSections()}
        >
          ${allExpanded ? this._t("collapse_all") : this._t("expand_all")}
        </button>
      </div>
    `;

    return html`
      <ha-card>
        <div class="mv-stack">
          ${
            showHeader
              ? renderCardHeader({
                  icon: "mdi:cog-outline",
                  badgeTone: "primary",
                  title: this._t("title"),
                  trailing: headerActions,
                })
              : nothing
          }

          ${renderPostLoadErrorBanner(this._widget.error, this._tc("retry"), () =>
            this._widget.refresh(),
          )}

          ${
            !resolvedData.can_manage
              ? renderAlertRow({
                  severity: "info",
                  icon: "mdi:lock-outline",
                  title: this._t("readonly_admin_hint"),
                })
              : nothing
          }

          ${
            this._reloadRecommended
              ? renderAlertRow({
                  severity: "info",
                  icon: "mdi:refresh",
                  title: this._t("reload_hint"),
                  action: html`
                    <button
                      type="button"
                      class="mv-btn-secondary ig-toolbar-btn"
                      @click=${() => this._reloadPage()}
                    >
                      ${this._t("reload_btn")}
                    </button>
                  `,
                })
              : nothing
          }

          <form novalidate @submit=${(ev: Event) => this._onSubmit(ev)}>
            <div class="ig-flat-list">
              ${INTEGRATION_SETTINGS_SECTIONS.map((sectionId) => {
                const isOpen = this._expandedSections.has(sectionId);
                const isDirty = dirtySections.has(sectionId);
                const hasError = errors.some((err) => err.section === sectionId);
                const bodyId = `${this._uid}-sec-${sectionId}`;
                return html`
                  <div class="ig-flat-section">
                    <button
                      type="button"
                      class="ig-disclosure-btn ${isDirty ? "is-dirty" : ""} ${hasError ? "is-invalid" : ""}"
                      aria-expanded=${isOpen ? "true" : "false"}
                      aria-controls=${bodyId}
                      @click=${() => this._toggleSection(sectionId)}
                    >
                      <span class="ig-disclosure-lead">
                        <ha-icon
                          class="ig-section-icon"
                          icon=${sectionIcon(sectionId)}
                          aria-hidden="true"
                        ></ha-icon>
                        <span class="ig-disclosure-text">
                          <span class="ig-disclosure-title-row">
                            <span class="ig-disclosure-title">${this._t(sectionTitleKey(sectionId))}</span>
                          </span>
                          <span class="ig-disclosure-sub">
                            ${renderSectionSummary(sectionId, ctx)}
                          </span>
                        </span>
                      </span>
                      <span class="ig-disclosure-trail">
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
                        <ha-icon
                          class="ig-chevron ${isOpen ? "is-open" : ""}"
                          icon="mdi:chevron-down"
                          aria-hidden="true"
                        ></ha-icon>
                      </span>
                    </button>
                    ${
                      isOpen
                        ? html`
                            <div class="ig-disclosure-body" id=${bodyId}>
                              ${renderIntegrationSettingsSectionBody(sectionId, ctx)}
                            </div>
                          `
                        : nothing
                    }
                  </div>
                `;
              })}
            </div>

            ${renderLiveRegion({
              role: "alert",
              politeness: "assertive",
              content: renderActionErrorBox({
                message: this._actionError,
                dismissLabel: this._tc("close"),
                onDismiss: () => {
                  this._actionError = null;
                },
              }),
            })}

            ${
              resolvedData.can_manage && (dirtyCount > 0 || this._saving)
                ? html`
                    <div class="ig-save-bar">
                      <span class="ig-save-status">
                        ${
                          dirtyCount === 1
                            ? this._t("unsaved_changes_one")
                            : this._t("unsaved_changes", { count: dirtyCount })
                        }
                      </span>
                      <div class="ig-save-actions">
                        <button
                          type="button"
                          class="mv-btn-secondary"
                          ?disabled=${this._saving}
                          @click=${() => this._discardChanges()}
                        >
                          ${this._t("discard")}
                        </button>
                        <button
                          type="submit"
                          class="mv-btn-primary"
                          ?disabled=${this._saving}
                        >
                          ${
                            this._saving
                              ? this._t("saving")
                              : this._t("save_changes_count", { count: dirtyCount })
                          }
                        </button>
                      </div>
                    </div>
                  `
                : nothing
            }
          </form>
        </div>
      </ha-card>
    `;
  }
}
