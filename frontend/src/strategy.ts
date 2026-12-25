/**
 * Meltem Modbus Lovelace Strategies (`custom:meltem-ventilation`):
 * - Dashboard Strategy (`ll-strategy-dashboard-meltem-ventilation`)
 * - View Strategy      (`ll-strategy-view-meltem-ventilation`)
 * - Section Strategy   (`ll-strategy-section-meltem-ventilation`)
 *
 * Layout generation and capability gating live in Python
 * (`meltem_ventilation/dashboard_config` WebSocket).
 */

import { defineElementOnce } from "./registry.ts";
import type { HassWebSocketMessage, HomeAssistant } from "./types.ts";

const _WS_TYPE_DASHBOARD_CONFIG = "meltem_ventilation/dashboard_config";
const _DEFAULT_VIEW = "overview";
const _DEFAULT_SECTION = "house";

export interface DashboardStrategyConfig {
  readonly type?: string;
  readonly title?: string;
  readonly entry_id?: string;
  readonly language?: string;
}

export interface ViewStrategyConfig {
  readonly type?: string;
  readonly view?: string;
  readonly unit?: string | number;
  readonly entry_id?: string;
  readonly title?: string;
  readonly icon?: string;
  readonly path?: string;
  readonly language?: string;
}

export interface SectionStrategyConfig {
  readonly type?: string;
  readonly section?: string;
  readonly unit?: string | number;
  readonly entry_id?: string;
  readonly column_span?: number;
  readonly language?: string;
}

interface _BaseStrategyConfig {
  readonly entry_id?: string;
  readonly language?: string;
}

interface _DashboardConfigTarget {
  readonly view?: string;
  readonly section?: string;
  readonly unit?: string;
}

function _cleanStr(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

function _cleanUnit(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return _cleanStr(value);
}

function _cleanPositiveInt(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

async function _fetchDashboardConfig(
  hass: HomeAssistant | null | undefined,
  config: _BaseStrategyConfig | null | undefined,
  target: _DashboardConfigTarget = {},
): Promise<Record<string, unknown>> {
  if (!hass || typeof hass.callWS !== "function") {
    throw new Error("Home Assistant WebSocket API (hass.callWS) is unavailable");
  }
  const wsMsg: HassWebSocketMessage = {
    type: _WS_TYPE_DASHBOARD_CONFIG,
  };
  if (target.view) wsMsg.view = target.view;
  if (target.section) wsMsg.section = target.section;
  if (target.unit) wsMsg.unit = target.unit;
  const entryId = _cleanStr(config?.entry_id);
  if (entryId) wsMsg.entry_id = entryId;
  const language =
    _cleanStr(config?.language) ?? _cleanStr(hass.locale?.language) ?? _cleanStr(hass.language);
  if (language) wsMsg.language = language;

  const result = await hass.callWS<Record<string, unknown>>(wsMsg);
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    throw new Error(`Invalid response from ${_WS_TYPE_DASHBOARD_CONFIG}`);
  }
  return { ...result };
}

export class MeltemDashboardStrategy extends HTMLElement {
  static async generate(
    config: DashboardStrategyConfig | null | undefined,
    hass: HomeAssistant,
  ): Promise<Record<string, unknown>> {
    const dashboard = await _fetchDashboardConfig(hass, config);
    const title = _cleanStr(config?.title);
    if (title) dashboard.title = title;
    return dashboard;
  }
}

export class MeltemViewStrategy extends HTMLElement {
  static async generate(
    config: ViewStrategyConfig | null | undefined,
    hass: HomeAssistant,
  ): Promise<Record<string, unknown>> {
    const viewConfig = await _fetchDashboardConfig(hass, config, {
      view: _cleanStr(config?.view) ?? _DEFAULT_VIEW,
      unit: _cleanUnit(config?.unit),
    });
    const title = _cleanStr(config?.title);
    const icon = _cleanStr(config?.icon);
    const path = _cleanStr(config?.path);
    if (title) viewConfig.title = title;
    if (icon) viewConfig.icon = icon;
    if (path) viewConfig.path = path;
    return viewConfig;
  }
}

export class MeltemSectionStrategy extends HTMLElement {
  static async generate(
    config: SectionStrategyConfig | null | undefined,
    hass: HomeAssistant,
  ): Promise<Record<string, unknown>> {
    const sectionConfig = await _fetchDashboardConfig(hass, config, {
      section: _cleanStr(config?.section) ?? _DEFAULT_SECTION,
      unit: _cleanUnit(config?.unit),
    });
    const columnSpan = _cleanPositiveInt(config?.column_span);
    if (columnSpan !== undefined) sectionConfig.column_span = columnSpan;
    return sectionConfig;
  }
}

defineElementOnce("ll-strategy-dashboard-meltem-ventilation", MeltemDashboardStrategy);
defineElementOnce("ll-strategy-view-meltem-ventilation", MeltemViewStrategy);
defineElementOnce("ll-strategy-section-meltem-ventilation", MeltemSectionStrategy);
