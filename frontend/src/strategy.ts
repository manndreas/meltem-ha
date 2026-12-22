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
import type { HomeAssistant } from "./types.ts";

export interface DashboardStrategyConfig {
  type?: string;
  title?: string;
  language?: string;
}

export interface ViewStrategyConfig {
  type?: string;
  view?: string;
  unit?: string;
  title?: string;
  icon?: string;
  path?: string;
  language?: string;
}

export interface SectionStrategyConfig {
  type?: string;
  section?: string;
  unit?: string;
  column_span?: number;
  language?: string;
}

function resolveStrategyLanguage(
  config: { language?: string } | undefined,
  hass: HomeAssistant | undefined,
): string | undefined {
  const raw = config?.language || hass?.locale?.language || hass?.language;
  return typeof raw === "string" && raw.trim() ? raw.trim() : undefined;
}

export class MeltemDashboardStrategy extends HTMLElement {
  static async generate(
    config: DashboardStrategyConfig | undefined,
    hass: HomeAssistant,
  ): Promise<Record<string, unknown>> {
    const wsMsg: Record<string, unknown> = {
      type: "meltem_ventilation/dashboard_config",
    };
    const lang = resolveStrategyLanguage(config, hass);
    if (lang) wsMsg.language = lang;
    const dashboard = await hass.callWS<Record<string, unknown>>(wsMsg);
    if (config?.title) {
      return { ...dashboard, title: config.title };
    }
    return dashboard;
  }
}

export class MeltemViewStrategy extends HTMLElement {
  static async generate(
    config: ViewStrategyConfig | undefined,
    hass: HomeAssistant,
  ): Promise<Record<string, unknown>> {
    const wsMsg: Record<string, unknown> = {
      type: "meltem_ventilation/dashboard_config",
      view: config?.view || "overview",
    };
    if (config?.unit) wsMsg.unit = config.unit;
    const lang = resolveStrategyLanguage(config, hass);
    if (lang) wsMsg.language = lang;
    const viewConfig = await hass.callWS<Record<string, unknown>>(wsMsg);
    return {
      ...viewConfig,
      ...(config?.title ? { title: config.title } : {}),
      ...(config?.icon ? { icon: config.icon } : {}),
      ...(config?.path ? { path: config.path } : {}),
    };
  }
}

export class MeltemSectionStrategy extends HTMLElement {
  static async generate(
    config: SectionStrategyConfig | undefined,
    hass: HomeAssistant,
  ): Promise<Record<string, unknown>> {
    const wsMsg: Record<string, unknown> = {
      type: "meltem_ventilation/dashboard_config",
      section: config?.section || "house",
    };
    if (config?.unit) wsMsg.unit = config.unit;
    const lang = resolveStrategyLanguage(config, hass);
    if (lang) wsMsg.language = lang;
    const sectionConfig = await hass.callWS<Record<string, unknown>>(wsMsg);
    if (
      typeof config?.column_span === "number" &&
      Number.isInteger(config.column_span) &&
      config.column_span > 0
    ) {
      return { ...sectionConfig, column_span: config.column_span };
    }
    return sectionConfig;
  }
}

defineElementOnce("ll-strategy-dashboard-meltem-ventilation", MeltemDashboardStrategy);
defineElementOnce("ll-strategy-view-meltem-ventilation", MeltemViewStrategy);
defineElementOnce("ll-strategy-section-meltem-ventilation", MeltemSectionStrategy);
