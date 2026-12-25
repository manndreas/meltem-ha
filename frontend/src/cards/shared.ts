/**
 * Shared runtime utilities for Meltem Modbus Lit cards.
 */

import { extractHaErrorMessage } from "../errors.ts";
import {
  type CardI18nCatalog,
  type CardLocale,
  COMMON_UI_I18N,
  type CommonUiI18nKey,
} from "../generated/i18n/common.ts";
import { detectLang, formatDecimal, isGermanLang } from "../shared/format.ts";
import type { HomeAssistant, LevelSourceKind, WriteStatusKind } from "../types.ts";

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

export type TerminalWriteIssueKind = "failed" | "mismatch" | "unconfirmed";

/** Return true when a coordinator write status represents a terminal failure/warning issue. */
export function isTerminalWriteIssue(
  status: WriteStatusKind | null | undefined,
): status is TerminalWriteIssueKind {
  return status === "failed" || status === "mismatch" || status === "unconfirmed";
}

/** Normalize a Lovelace `unit` / `entity` config target (trimmed string or finite number). */
export function normalizeTargetRef(raw: unknown): string | undefined {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return trimmed || undefined;
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return String(raw);
  }
  return undefined;
}

/** CO₂ calm traffic-light orientation (`< 800`, `800–1200`, `> 1200 ppm`). */
export function co2ChipTone(ppm: number | null): ChipTone {
  if (ppm === null) return "neutral";
  if (ppm > 1200) return "error";
  if (ppm >= 800) return "warn";
  return "ok";
}

interface WriteStatusBadge {
  status: Exclude<WriteStatusKind, "superseded">;
  label: string;
  tone: ChipTone;
  icon: string;
  detail: string | null;
}

/** Map coordinator `write_status` (and optional `level_source`) to an honest user-facing badge. */
export function computeWriteStatusBadge(
  status: WriteStatusKind | null | undefined,
  detail: string | null,
  common: Readonly<Record<CommonUiI18nKey, string>>,
  options?: { showConfirmed?: boolean; levelSource?: LevelSourceKind | null },
): WriteStatusBadge | null {
  switch (status) {
    case "confirmed":
      return options?.showConfirmed
        ? {
            status: "confirmed",
            label: common.confirmed,
            tone: "ok",
            icon: "mdi:check-circle-outline",
            detail: null,
          }
        : null;
    case "pending":
      return {
        status: "pending",
        label: common.pending,
        tone: "info",
        icon: "mdi:progress-clock",
        detail: null,
      };
    case "mismatch":
      return {
        status: "mismatch",
        label: common.mismatch,
        tone: "warn",
        icon: "mdi:alert-outline",
        detail,
      };
    case "unconfirmed":
      return {
        status: "unconfirmed",
        label: common.unconfirmed,
        tone: "warn",
        icon: "mdi:clock-alert-outline",
        detail,
      };
    case "unverifiable":
      return {
        status: "unverifiable",
        label: common.unverifiable,
        tone: "info",
        icon: "mdi:information-outline",
        detail,
      };
    case "failed":
      return {
        status: "failed",
        label: common.failed,
        tone: "error",
        icon: "mdi:alert-circle-outline",
        detail,
      };
    default:
      if (options?.levelSource === "pending") {
        return {
          status: "pending",
          label: common.pending,
          tone: "info",
          icon: "mdi:progress-clock",
          detail: null,
        };
      }
      return null;
  }
}

/** Format a localized dehumidification tooltip with absolute humidity values (`g/m³`). */
export function formatDehumTooltip(
  dehumidificationPossible: boolean | null | undefined,
  supplyAbs: number | null,
  extractAbs: number | null,
  lang: string,
  customTemplate?: string,
): string {
  const supply = supplyAbs !== null ? formatDecimal(supplyAbs, 1, lang) : "—";
  const extract = extractAbs !== null ? formatDecimal(extractAbs, 1, lang) : "—";
  const template =
    customTemplate ??
    tCard(
      COMMON_UI_I18N,
      lang,
      dehumidificationPossible === true ? "dehumidify_tooltip_yes" : "dehumidify_tooltip_no",
    );
  return template.replaceAll("{supply}", supply).replaceAll("{extract}", extract);
}

/** Build a stable watch-key signature for fallback polling across a set of entity IDs. */
export function buildEntityWatchKey(
  states: HomeAssistant["states"] | undefined,
  entityIds: Iterable<string | null | undefined>,
): string {
  if (!states) return "";
  const idSet = new Set<string>();
  for (const id of entityIds) {
    if (id) idSet.add(id);
  }
  return Array.from(idSet)
    .sort()
    .map((id) => `${id}:${states[id]?.state ?? ""}:${states[id]?.last_updated ?? ""}`)
    .join("|");
}

interface SensorCapableUnitLike {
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

/** Build sequential HA service-call targets from a computed sensor-return plan. */
export function buildSensorReturnTargets(
  hass: HomeAssistant,
  plan: SensorReturnPlan,
): SequentialUnitWriteTarget[] {
  return [
    ...plan.sensorTargets.map((target) => ({
      unitName: target.unitName,
      run: () =>
        callHaService(hass, "select", "select_option", {
          entity_id: target.entityId,
          option: target.option,
        }),
    })),
    ...plan.plainBalancedTargets.map((target) => ({
      unitName: target.unitName,
      run: () =>
        callHaService(
          hass,
          "meltem_ventilation",
          "set_airflow",
          { supply_airflow: target.airflow, extract_airflow: target.airflow },
          { device_id: target.deviceId },
        ),
    })),
  ];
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

export interface SequentialUnitWriteTarget {
  unitName: string;
  run: () => Promise<void>;
}

interface SequentialWriteBatchResult {
  ok: boolean;
  updated: string[];
  aborted: boolean;
  failedUnit?: string;
  errorMessage?: string;
}

/**
 * Execute per-unit Modbus writes strictly sequentially (`for ... of`, never `Promise.all`)
 * with fail-fast partial-write reporting (`common_ui.error_partial_write`) and stale-run abort.
 */
export async function runSequentialUnitWrites(
  targets: readonly SequentialUnitWriteTarget[],
  lang: string,
  isActive: () => boolean,
): Promise<SequentialWriteBatchResult> {
  const updated: string[] = [];
  for (const target of targets) {
    if (!isActive()) {
      return { ok: false, updated, aborted: true };
    }
    try {
      await target.run();
      updated.push(target.unitName);
    } catch (err: unknown) {
      if (!isActive()) {
        return { ok: false, updated, aborted: true };
      }
      const reason = extractHaErrorMessage(err, undefined, lang);
      const errorMessage =
        updated.length > 0
          ? tCard(COMMON_UI_I18N, lang, "error_partial_write", {
              unit: target.unitName,
              reason,
              updated_units: updated.join(", "),
            })
          : reason;
      return {
        ok: false,
        updated,
        aborted: false,
        failedUnit: target.unitName,
        errorMessage,
      };
    }
  }
  return { ok: true, updated, aborted: !isActive() };
}

export function resolveCardLang(
  hass: HomeAssistant | null | undefined,
  configLanguage?: string,
  fallbackLanguage?: string,
): string {
  return detectLang(hass, configLanguage, fallbackLanguage);
}

function _cardLocale(lang: string | null | undefined): CardLocale {
  return isGermanLang(lang) ? "de" : "en";
}

export function tCard<K extends string>(
  catalog: CardI18nCatalog<K>,
  lang: string | null | undefined,
  key: K,
  params?: Readonly<Record<string, string | number>>,
): string {
  let text = catalog[_cardLocale(lang)][key];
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
  return catalog[_cardLocale(lang)];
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

/** Return true when a room subview link is allowed (absolute path or opted-in via config). */
export function canNavigateRoom(
  path: string | null | undefined,
  roomNavigationEnabled?: boolean,
): path is string {
  if (!path) return false;
  return roomNavigationEnabled === true || path.startsWith("/");
}

/** Resolve an `href` string for a relative or absolute HA Lovelace navigation path. */
export function resolveRoomHref(path: string): string {
  const pathname = typeof window !== "undefined" ? (window.location?.pathname ?? "") : "";
  return resolveNavigationPath(pathname, path);
}

/** Handle primary-button clicks on SPA `<a href>` links without breaking modifier-click new tabs. */
export function handleSpaLinkClick(ev: MouseEvent, path: string | null | undefined): void {
  if (!path) return;
  if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) return;
  ev.preventDefault();
  navigateToLovelacePath(path);
}

/** Focus the first enabled matching Shadow DOM element after the host's next Lit update completes. */
export function focusShadowElement(
  host: Element & { updateComplete: Promise<unknown>; shadowRoot: ShadowRoot | null },
  selectorOrSelectors: string | readonly string[],
): void {
  const selectors =
    typeof selectorOrSelectors === "string" ? [selectorOrSelectors] : selectorOrSelectors;
  void host.updateComplete.then(() => {
    if (!host.isConnected) return;
    for (const selector of selectors) {
      const candidates = Array.from(host.shadowRoot?.querySelectorAll<HTMLElement>(selector) ?? []);
      const target = candidates.find((el) => !(el as HTMLButtonElement).disabled);
      if (target) {
        target.focus();
        return;
      }
    }
  });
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
