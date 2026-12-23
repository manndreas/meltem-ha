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

export function resolveCardLang(
  hass: HomeAssistant | null | undefined,
  configLanguage?: string,
): string {
  return configLanguage || hass?.locale?.language || hass?.language || "en";
}

export function resolveCardLangKey(
  hass: HomeAssistant | null | undefined,
  configLanguage?: string,
): "en" | "de" {
  return isGermanLang(resolveCardLang(hass, configLanguage)) ? "de" : "en";
}

export function normalizeCardLocale(lang: string | null | undefined): CardLocale {
  return isGermanLang(lang) ? "de" : "en";
}

export function tCard<K extends string>(
  catalog: CardI18nCatalog<K>,
  lang: string | null | undefined,
  key: K,
  overrides?: Readonly<Record<string, string>> | null,
  params?: Readonly<Record<string, string | number>>,
): string {
  const override = overrides?.[key];
  let text = override || catalog[normalizeCardLocale(lang)][key];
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
  overrides?: Readonly<Record<string, string>> | null,
): Readonly<Record<K, string>> {
  const base = catalog[normalizeCardLocale(lang)];
  if (!overrides) return base;
  const merged: Record<string, string> = { ...base };
  for (const [k, v] of Object.entries(overrides)) {
    if (v) merged[k] = v;
  }
  return merged as Readonly<Record<K, string>>;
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
