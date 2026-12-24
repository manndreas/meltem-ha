/**
 * Shared runtime utilities for Meltem Modbus Lit cards.
 */

import type { CardI18nCatalog, CardLocale } from "../generated/card_i18n.ts";
import { isGermanLang } from "../shared/format.ts";
import type { HomeAssistant } from "../types.ts";

export { isGermanLang };

export type CardTone = "green" | "blue" | "amber" | "red" | "grey";
export type ChipTone = "neutral" | "ok" | "warn" | "error" | "info";

/** Default airflow (m³/h) restored when returning from cross-ventilation to balanced mode. */
export const DEFAULT_BALANCED_RETURN_AIRFLOW = 35;

/** Window CustomEvent dispatched by HRV cards to focus the top climate chart on a specific unit. */
export const CLIMATE_CHART_SELECT_UNIT_EVENT = "meltem-climate-chart-select-unit";

const _SENSOR_CONTROL_MODES = new Set(["humidity_control", "co2_control", "automatic"]);

/** Return true when `operation_mode` is an active sensor-driven control mode. */
export function isSensorControlledOperationMode(mode: string | null | undefined): boolean {
  return typeof mode === "string" && _SENSOR_CONTROL_MODES.has(mode);
}

export interface SensorCapableUnitLike {
  name: string;
  device_id: string | null;
  max_airflow: number;
  available: boolean;
  supply_air_flow: number | null;
  extract_air_flow: number | null;
  operation_mode: string | null;
  operation_mode_entity_id: string | null;
  default_sensor_mode: string | null;
}

export interface SensorModeTarget {
  entityId: string;
  unitName: string;
  option: string;
}

export interface PlainBalancedTarget {
  deviceId: string;
  unitName: string;
  airflow: number;
}

export interface SensorReturnPlan {
  sensorTargets: SensorModeTarget[];
  plainBalancedTargets: PlainBalancedTarget[];
}

/** Return true when a unit exposes both an `operation_mode` entity and a default sensor mode. */
export function isSensorCapableUnit(
  unit: Pick<SensorCapableUnitLike, "operation_mode_entity_id" | "default_sensor_mode">,
): boolean {
  return Boolean(unit.operation_mode_entity_id && unit.default_sensor_mode);
}

/**
 * Plan sequential targets to leave cross-ventilation and return to sensor control:
 * - Online sensor-capable units not already in any sensor-driven mode (`humidity_control`,
 *   `co2_control`, `automatic`) switch to `default_sensor_mode`.
 * - Online plain units currently unbalanced (or with unknown live flows) restore to balanced
 *   `returnFlow` so no plain unit is stranded in one-sided airflow.
 */
export function planSensorReturn(
  units: readonly SensorCapableUnitLike[],
  returnFlow: number,
): SensorReturnPlan {
  const sensorTargets: SensorModeTarget[] = [];
  const plainBalancedTargets: PlainBalancedTarget[] = [];
  const safeFlow = Number.isFinite(returnFlow) && returnFlow > 0 ? Math.round(returnFlow) : 1;

  for (const unit of units) {
    if (!unit.available) continue;
    if (unit.operation_mode_entity_id && unit.default_sensor_mode) {
      if (!isSensorControlledOperationMode(unit.operation_mode)) {
        sensorTargets.push({
          entityId: unit.operation_mode_entity_id,
          unitName: unit.name,
          option: unit.default_sensor_mode,
        });
      }
      continue;
    }
    if (!unit.device_id) continue;
    const isBalanced =
      unit.supply_air_flow !== null &&
      unit.extract_air_flow !== null &&
      unit.supply_air_flow === unit.extract_air_flow;
    if (!isBalanced) {
      const cap =
        Number.isFinite(unit.max_airflow) && unit.max_airflow > 0
          ? Math.round(unit.max_airflow)
          : 100;
      plainBalancedTargets.push({
        deviceId: unit.device_id,
        unitName: unit.name,
        airflow: Math.min(cap, safeFlow),
      });
    }
  }

  return { sensorTargets, plainBalancedTargets };
}

export function resolveCardLang(
  hass: HomeAssistant | null | undefined,
  configLanguage?: string,
  fallbackLanguage?: string,
): string {
  return configLanguage || hass?.locale?.language || hass?.language || fallbackLanguage || "en";
}

export function resolveCardLangKey(
  hass: HomeAssistant | null | undefined,
  configLanguage?: string,
  fallbackLanguage?: string,
): "en" | "de" {
  return isGermanLang(resolveCardLang(hass, configLanguage, fallbackLanguage)) ? "de" : "en";
}

export function normalizeCardLocale(lang: string | null | undefined): CardLocale {
  return isGermanLang(lang) ? "de" : "en";
}

export function tCard<K extends string>(
  catalog: CardI18nCatalog<K>,
  lang: string | null | undefined,
  key: K,
  params?: Readonly<Record<string, string | number>>,
): string {
  let text = catalog[normalizeCardLocale(lang)][key];
  if (params) {
    for (const [paramKey, paramVal] of Object.entries(params)) {
      text = text.replaceAll(`{${paramKey}}`, String(paramVal));
    }
  }
  return text;
}

export function resolveCardLabels<K extends string>(
  catalog: CardI18nCatalog<K>,
  lang: string | null | undefined,
): Readonly<Record<K, string>> {
  return catalog[normalizeCardLocale(lang)];
}

export function unrefTimer(timer: unknown): void {
  const handle = timer as { unref?: () => void } | null;
  handle?.unref?.();
}

export function dispatchMoreInfo(host: EventTarget, entityId: string): void {
  if (!entityId) return;
  host.dispatchEvent(
    new CustomEvent("hass-more-info", {
      detail: { entityId },
      bubbles: true,
      composed: true,
    }),
  );
}

export function resolveNavigationPath(currentPathname: string, targetPath: string): string {
  const cleanTarget = targetPath.trim();
  if (!cleanTarget) return currentPathname || "/";
  if (cleanTarget.startsWith("/")) {
    return `/${cleanTarget.replace(/^\/+/, "")}`;
  }
  const trimmed = (currentPathname || "").replace(/\/+$/, "");
  const segments = trimmed.split("/").filter(Boolean);
  if (segments.length >= 2) {
    return `/${segments.slice(0, -1).join("/")}/${cleanTarget}`;
  }
  if (segments.length === 1) {
    return `/${segments[0]}/${cleanTarget}`;
  }
  return `/${cleanTarget}`;
}

export function navigateToLovelacePath(targetPath: string | undefined): void {
  if (!targetPath) return;
  if (typeof window === "undefined") return;
  const resolved = resolveNavigationPath(window.location?.pathname ?? "", targetPath);
  if (window.history && typeof window.history.pushState === "function") {
    window.history.pushState(null, "", resolved);
  }
  window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
}

export async function callHaService(
  hass: HomeAssistant,
  domain: string,
  service: string,
  serviceData: Record<string, unknown> = {},
  target?: Record<string, unknown>,
): Promise<void> {
  if (typeof hass.callService === "function") {
    if (target) {
      await hass.callService(domain, service, serviceData, target);
    } else {
      await hass.callService(domain, service, serviceData);
    }
    return;
  }
  if (typeof hass.callWS === "function") {
    const msg: Record<string, unknown> = {
      type: "call_service",
      domain,
      service,
      service_data: serviceData,
    };
    if (target) {
      msg.target = target;
    }
    await hass.callWS(msg);
    return;
  }
  throw new Error(`Unable to call Home Assistant service ${domain}.${service}`);
}
