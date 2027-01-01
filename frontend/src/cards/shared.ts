/**
 * Shared runtime utilities for Meltem Modbus Lit cards.
 */

import { extractHaErrorMessage } from "../errors.ts";
import {
  type CardI18nCatalog,
  type CardLocale,
  COMMON_UI_I18N,
  type CommonUiI18nKey,
  SUPPORTED_CARD_LOCALES,
} from "../generated/i18n/common.ts";
import { detectLang, formatDecimal, isGermanLang, ownGet } from "../shared/format.ts";

export {
  handleRovingTabKeydown,
  type RovingOrientation,
  type RovingTabOptions,
  resolveNextTabIndex,
} from "../controllers/roving_tab.ts";
export { type CardLocale, SUPPORTED_CARD_LOCALES } from "../generated/i18n/common.ts";
export {
  cleanEntityId,
  finiteNumber,
  isFiniteNumber,
  safeDomId,
} from "../shared/format.ts";
export { CLIMATE_CHART_SELECT_UNIT_EVENT } from "../shared/ws_commands.ts";

import type {
  HassEntities,
  HassServiceTarget,
  HassWebSocketMessage,
  HomeAssistant,
  LevelSourceKind,
  WriteStatusKind,
} from "../types.ts";

export type CardTone = "green" | "blue" | "amber" | "red" | "grey";
export type ChipTone = "neutral" | "ok" | "warn" | "error" | "info";

/** Default airflow (m³/h) restored when returning from cross-ventilation to balanced mode. */
export const DEFAULT_BALANCED_RETURN_AIRFLOW = 35;

const _SENSOR_CONTROL_MODES: ReadonlySet<string> = new Set([
  "humidity_control",
  "co2_control",
  "automatic",
]);
const _AUTOMATED_OPERATION_MODES: ReadonlySet<string> = new Set([
  "humidity_control",
  "co2_control",
  "automatic",
  "interval",
  "temperature_program",
  "night_ventilation",
]);
const _TEMPLATE_PARAM_RE = /\{([^{}]+)\}/g;
const _NAV_CONTROL_RE = /\p{Cc}/u;
const _NAV_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const _NAV_STRIP_WS_CTRL_RE = /[\p{Cc}\s]+/gu;
const _EXECUTABLE_SCHEME_RE = /^(?:javascript|vbscript|data):/i;
const _DOCUMENT_NODE = 9;

/** Return true when `operation_mode` is an active sensor-driven control mode. */
export function isSensorControlledOperationMode(mode: string | null | undefined): boolean {
  return typeof mode === "string" && _SENSOR_CONTROL_MODES.has(mode.trim());
}

/** Return true when `operation_mode` is an active sensor-driven mode or local app program. */
export function isAutomatedOperationMode(mode: string | null | undefined): boolean {
  return typeof mode === "string" && _AUTOMATED_OPERATION_MODES.has(mode.trim());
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
export function co2ChipTone(ppm: number | null | undefined): ChipTone {
  if (typeof ppm !== "number" || !Number.isFinite(ppm)) return "neutral";
  if (ppm > 1200) return "error";
  if (ppm >= 800) return "warn";
  return "ok";
}

export interface WriteStatusBadge {
  readonly status: Exclude<WriteStatusKind, "superseded">;
  readonly label: string;
  readonly tone: ChipTone;
  readonly icon: string;
  readonly detail: string | null;
}

export interface WriteStatusBadgeOptions {
  readonly showConfirmed?: boolean;
  readonly levelSource?: LevelSourceKind | null;
}

type DetailWriteStatusKind = "mismatch" | "unconfirmed" | "unverifiable" | "failed";

interface WriteBadgeSpec {
  readonly labelKey: DetailWriteStatusKind;
  readonly tone: ChipTone;
  readonly icon: string;
}

const _WRITE_DETAIL_SPECS: Readonly<Record<DetailWriteStatusKind, WriteBadgeSpec>> = {
  mismatch: { labelKey: "mismatch", tone: "warn", icon: "mdi:alert-outline" },
  unconfirmed: { labelKey: "unconfirmed", tone: "warn", icon: "mdi:clock-alert-outline" },
  unverifiable: { labelKey: "unverifiable", tone: "info", icon: "mdi:information-outline" },
  failed: { labelKey: "failed", tone: "error", icon: "mdi:alert-circle-outline" },
};

/** Map coordinator `write_status` (and optional `level_source`) to an honest user-facing badge. */
export function computeWriteStatusBadge(
  status: WriteStatusKind | null | undefined,
  detail: string | null | undefined,
  common: Readonly<Record<CommonUiI18nKey, string>>,
  options?: WriteStatusBadgeOptions,
): WriteStatusBadge | null {
  if (status === "confirmed") {
    return options?.showConfirmed
      ? {
          status: "confirmed",
          label: common.confirmed,
          tone: "ok",
          icon: "mdi:check-circle-outline",
          detail: null,
        }
      : null;
  }
  if (
    status === "mismatch" ||
    status === "unconfirmed" ||
    status === "unverifiable" ||
    status === "failed"
  ) {
    const spec = _WRITE_DETAIL_SPECS[status];
    const cleanDetail = typeof detail === "string" ? detail.trim() || null : null;
    return {
      status,
      label: common[spec.labelKey],
      tone: spec.tone,
      icon: spec.icon,
      detail: cleanDetail,
    };
  }
  if (status === "pending" || options?.levelSource === "pending") {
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

/**
 * Single-pass, prototype-safe `{param}` template interpolation.
 *
 * Unknown placeholders are left untouched; substituted values are never
 * re-scanned for subsequent placeholder tokens.
 */
export function interpolateTemplate(
  template: string,
  params: Readonly<Record<string, string | number>>,
): string {
  return template.replace(_TEMPLATE_PARAM_RE, (match, paramKey: string) => {
    const val = ownGet(params, paramKey);
    return val !== undefined ? String(val) : match;
  });
}

/** Format a localized dehumidification tooltip with absolute humidity values (`g/m³`). */
export function formatDehumTooltip(
  dehumidificationPossible: boolean | null | undefined,
  supplyAbs: number | null | undefined,
  extractAbs: number | null | undefined,
  lang: string | null | undefined,
  customTemplate?: string,
): string {
  const params = {
    supply: formatDecimal(supplyAbs, 1, lang),
    extract: formatDecimal(extractAbs, 1, lang),
  };
  if (customTemplate !== undefined) {
    return interpolateTemplate(customTemplate, params);
  }
  return tCard(
    COMMON_UI_I18N,
    lang,
    dehumidificationPossible === true ? "dehumidify_tooltip_yes" : "dehumidify_tooltip_no",
    params,
  );
}

/** Build a stable watch-key signature for fallback polling across a set of entity IDs. */
export function buildEntityWatchKey(
  states: HassEntities | null | undefined,
  entityIds: Iterable<string | null | undefined>,
): string {
  if (!states) return "";
  const idSet = new Set<string>();
  for (const id of entityIds) {
    const trimmed = id?.trim();
    if (trimmed) idSet.add(trimmed);
  }
  if (idSet.size === 0) return "";
  return Array.from(idSet)
    .sort()
    .map((id) => {
      const entity = ownGet(states, id);
      return `${id}:${entity?.state ?? ""}:${entity?.last_updated ?? ""}`;
    })
    .join("|");
}

export interface SensorCapableUnitLike {
  readonly name: string;
  readonly device_id: string | null;
  readonly max_airflow: number;
  readonly available: boolean;
  readonly supply_air_flow: number | null;
  readonly extract_air_flow: number | null;
  readonly operation_mode: string | null;
  readonly operation_mode_entity_id: string | null;
  readonly default_sensor_mode: string | null;
}

export interface SensorModeTarget {
  readonly entityId: string;
  readonly unitName: string;
  readonly option: string;
}

export interface PlainBalancedTarget {
  readonly deviceId: string;
  readonly unitName: string;
  readonly airflow: number;
}

export interface SensorReturnPlan {
  readonly sensorTargets: SensorModeTarget[];
  readonly plainBalancedTargets: PlainBalancedTarget[];
}

/** Build sequential HA service-call targets from a computed sensor-return plan. */
export function buildSensorReturnTargets(
  hass: HomeAssistant,
  plan: Readonly<{
    readonly sensorTargets: readonly SensorModeTarget[];
    readonly plainBalancedTargets: readonly PlainBalancedTarget[];
  }>,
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
  return Boolean(unit.operation_mode_entity_id?.trim() && unit.default_sensor_mode?.trim());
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
  const safeFlow =
    Number.isFinite(returnFlow) && returnFlow > 0 ? Math.max(1, Math.round(returnFlow)) : 1;

  for (const unit of units) {
    if (!unit.available) continue;
    const modeEntityId = unit.operation_mode_entity_id?.trim() || "";
    const defaultSensorMode = unit.default_sensor_mode?.trim() || "";
    if (modeEntityId && defaultSensorMode) {
      if (!isSensorControlledOperationMode(unit.operation_mode)) {
        sensorTargets.push({
          entityId: modeEntityId,
          unitName: unit.name,
          option: defaultSensorMode,
        });
      }
      continue;
    }
    const deviceId = unit.device_id?.trim() || "";
    if (!deviceId) continue;
    const isBalanced =
      typeof unit.supply_air_flow === "number" &&
      Number.isFinite(unit.supply_air_flow) &&
      typeof unit.extract_air_flow === "number" &&
      Number.isFinite(unit.extract_air_flow) &&
      unit.supply_air_flow === unit.extract_air_flow;
    if (!isBalanced) {
      const roundedCap = Number.isFinite(unit.max_airflow) ? Math.round(unit.max_airflow) : 0;
      const cap = roundedCap > 0 ? roundedCap : 100;
      plainBalancedTargets.push({
        deviceId,
        unitName: unit.name,
        airflow: Math.min(cap, safeFlow),
      });
    }
  }

  return { sensorTargets, plainBalancedTargets };
}

export interface SequentialUnitWriteTarget {
  readonly unitName: string;
  readonly run: () => Promise<void>;
}

export interface SequentialWriteBatchResult {
  readonly ok: boolean;
  readonly updated: string[];
  readonly aborted: boolean;
  readonly failedUnit?: string;
  readonly errorMessage?: string;
}

/**
 * Execute per-unit Modbus writes strictly sequentially (`for ... of`, never `Promise.all`)
 * with fail-fast partial-write reporting (`common_ui.error_partial_write`), optional
 * completion progress notifications, and stale-run abort.
 */
export async function runSequentialUnitWrites(
  targets: readonly SequentialUnitWriteTarget[],
  lang: string | null | undefined,
  isActive: () => boolean,
  onProgress?: (completed: number, total: number) => void,
): Promise<SequentialWriteBatchResult> {
  const total = targets.length;
  const updated: string[] = [];
  for (const target of targets) {
    if (!isActive()) {
      return { ok: false, updated, aborted: true };
    }
    try {
      await target.run();
      updated.push(target.unitName);
      if (onProgress && isActive()) {
        onProgress(updated.length, total);
      }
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
  if (!isActive()) {
    return { ok: false, updated, aborted: true };
  }
  return { ok: true, updated, aborted: false };
}

export function resolveCardLang(
  hass: HomeAssistant | null | undefined,
  configLanguage?: string | null,
  fallbackLanguage?: string | null,
): string {
  return detectLang(hass, configLanguage, fallbackLanguage);
}

const _SUPPORTED_CARD_LOCALE_SET: ReadonlySet<string> = new Set(SUPPORTED_CARD_LOCALES);

/** Resolve a BCP-47 language tag to a supported card locale from `SUPPORTED_CARD_LOCALES`. */
export function normalizeCardLocale(lang: string | null | undefined): CardLocale {
  const raw = typeof lang === "string" ? lang.trim().toLowerCase().replace(/_/g, "-") : "";
  if (raw) {
    if (_SUPPORTED_CARD_LOCALE_SET.has(raw)) {
      return raw as CardLocale;
    }
    const base = raw.split("-")[0];
    if (_SUPPORTED_CARD_LOCALE_SET.has(base)) {
      return base as CardLocale;
    }
  }
  return SUPPORTED_CARD_LOCALES[0];
}

export function tCard<K extends string>(
  catalog: CardI18nCatalog<K>,
  lang: string | null | undefined,
  key: K,
  params?: Readonly<Record<string, string | number>>,
): string {
  const labels = catalog[normalizeCardLocale(lang)];
  const text = ownGet(labels, key) ?? "";
  return params ? interpolateTemplate(text, params) : text;
}

export function resolveCardLabels<K extends string>(
  catalog: CardI18nCatalog<K>,
  lang: string | null | undefined,
): Readonly<Record<K, string>> {
  return catalog[normalizeCardLocale(lang)];
}

function _resolveTargetWindow(host?: EventTarget | null): Window | null {
  if (host) {
    const asNode = host as Partial<Node>;
    if (typeof asNode.nodeType === "number") {
      const doc = asNode.nodeType === _DOCUMENT_NODE ? (host as Document) : asNode.ownerDocument;
      if (doc?.defaultView) return doc.defaultView;
    } else {
      const asWin = host as Partial<Window>;
      if (asWin.window === host) return host as Window;
      if (asWin.document?.defaultView) return asWin.document.defaultView;
    }
  }
  return typeof window !== "undefined" ? window : null;
}

function _resolveCustomEventCtor(targetWindow: Window | null): typeof CustomEvent | null {
  const winCtor = (targetWindow as { CustomEvent?: typeof CustomEvent } | null)?.CustomEvent;
  if (typeof winCtor === "function") return winCtor;
  return typeof CustomEvent === "function" ? CustomEvent : null;
}

/** Dispatch Home Assistant's native `hass-more-info` dialog event from `host`. */
export function dispatchMoreInfo(
  host: EventTarget | null | undefined,
  entityId: string | null | undefined,
): void {
  if (!host || typeof host.dispatchEvent !== "function") return;
  const cleanEntityId = typeof entityId === "string" ? entityId.trim() : "";
  if (!cleanEntityId) return;
  const EventCtor = _resolveCustomEventCtor(_resolveTargetWindow(host));
  if (!EventCtor) return;
  host.dispatchEvent(
    new EventCtor("hass-more-info", {
      detail: { entityId: cleanEntityId },
      bubbles: true,
      composed: true,
    }),
  );
}

function _normalizeSafeNavigationTarget(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (_NAV_CONTROL_RE.test(trimmed)) return null;
  if (trimmed.includes("\\")) return null;
  if (trimmed.startsWith("//")) return null;
  if (_NAV_SCHEME_RE.test(trimmed)) return null;
  return trimmed;
}

function _normalizeSafeCurrentPathname(currentPathname: string): string {
  const safe = _normalizeSafeNavigationTarget(currentPathname);
  return safe?.startsWith("/") ? safe : "/";
}

function _resolveCleanNavigationPath(currentPathname: string, cleanTarget: string): string {
  if (cleanTarget.startsWith("/")) {
    return cleanTarget;
  }
  const trimmed = _normalizeSafeCurrentPathname(currentPathname).replace(/\/+$/, "");
  const segments = trimmed.split("/").filter(Boolean);
  if (segments.length >= 2) {
    return `/${segments.slice(0, -1).join("/")}/${cleanTarget}`;
  }
  if (segments.length === 1) {
    return `/${segments[0]}/${cleanTarget}`;
  }
  return `/${cleanTarget}`;
}

/**
 * Resolve a relative or root-relative Home Assistant Lovelace navigation path.
 * Falls back to the normalized current pathname (or `"/"`) when `targetPath` is blank or unsafe.
 */
export function resolveNavigationPath(currentPathname: string, targetPath: string): string {
  const cleanTarget = _normalizeSafeNavigationTarget(targetPath);
  if (!cleanTarget) return _normalizeSafeCurrentPathname(currentPathname);
  return _resolveCleanNavigationPath(currentPathname, cleanTarget);
}

export interface NavigateOptions {
  readonly replace?: boolean;
  readonly host?: EventTarget | null;
}

/**
 * Navigate Home Assistant's SPA router to an internal Lovelace or config path.
 * Ignores blank, external, protocol-relative, backslash, and scheme URLs (e.g. `javascript:`).
 */
export function navigateToLovelacePath(
  targetPath: string | null | undefined,
  options?: NavigateOptions,
): void {
  const cleanTarget = _normalizeSafeNavigationTarget(targetPath);
  if (!cleanTarget) return;
  const targetWindow = _resolveTargetWindow(options?.host);
  if (!targetWindow) return;
  const resolved = _resolveCleanNavigationPath(targetWindow.location?.pathname ?? "", cleanTarget);
  const replace = options?.replace === true;
  const historyObj = targetWindow.history;
  const updateHistory = replace ? historyObj?.replaceState : historyObj?.pushState;
  if (typeof updateHistory === "function") {
    try {
      updateHistory.call(historyObj, null, "", resolved);
    } catch {
      return;
    }
  }
  const EventCtor = _resolveCustomEventCtor(targetWindow);
  if (EventCtor && typeof targetWindow.dispatchEvent === "function") {
    targetWindow.dispatchEvent(new EventCtor("location-changed", { detail: { replace } }));
  }
}

/** Return true when a room subview link is allowed (absolute path or opted-in via config). */
export function canNavigateRoom(
  path: string | null | undefined,
  roomNavigationEnabled?: boolean,
): path is string {
  const clean = _normalizeSafeNavigationTarget(path);
  if (!clean) return false;
  return roomNavigationEnabled === true || clean.startsWith("/");
}

/** Resolve an `href` string for a relative or absolute HA Lovelace navigation path. */
export function resolveRoomHref(path: string, host?: EventTarget | null): string {
  const pathname = _resolveTargetWindow(host)?.location?.pathname ?? "";
  return resolveNavigationPath(pathname, path);
}

/** Handle primary-button clicks on SPA `<a href>` links without breaking modifier-click new tabs. */
export function handleSpaLinkClick(ev: MouseEvent, path: string | null | undefined): void {
  if (ev.defaultPrevented) return;
  if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) return;
  const cleanTarget = _normalizeSafeNavigationTarget(path);
  if (!cleanTarget) {
    if (
      typeof path === "string" &&
      _EXECUTABLE_SCHEME_RE.test(path.replace(_NAV_STRIP_WS_CTRL_RE, ""))
    ) {
      ev.preventDefault();
    }
    return;
  }
  ev.preventDefault();
  navigateToLovelacePath(cleanTarget, { host: ev.currentTarget ?? ev.target });
}

/** Focus the first enabled matching Shadow DOM element after the host's next Lit update completes. */
export function focusShadowElement(
  host: Element & { updateComplete: Promise<unknown>; shadowRoot: ShadowRoot | null },
  selectorOrSelectors: string | readonly string[],
): void {
  const selectors =
    typeof selectorOrSelectors === "string" ? [selectorOrSelectors] : selectorOrSelectors;
  if (selectors.length === 0) return;
  void host.updateComplete.then(
    () => {
      const root = host.shadowRoot;
      if (!host.isConnected || !root) return;
      for (const selector of selectors) {
        if (!selector) continue;
        let candidates: NodeListOf<HTMLElement>;
        try {
          candidates = root.querySelectorAll<HTMLElement>(selector);
        } catch {
          continue;
        }
        for (const candidate of candidates) {
          if (
            !(candidate as HTMLButtonElement).disabled &&
            !candidate.hidden &&
            typeof candidate.focus === "function"
          ) {
            candidate.focus();
            return;
          }
        }
      }
    },
    () => {
      // Ignore rejected updateComplete promises (e.g. teardown mid-render).
    },
  );
}

/**
 * Invoke a Home Assistant service via `hass.callService` when available,
 * falling back to the `call_service` WebSocket command without retrying failures.
 */
export async function callHaService(
  hass: HomeAssistant,
  domain: string,
  service: string,
  serviceData: Readonly<Record<string, unknown>> = {},
  target?: HassServiceTarget,
): Promise<void> {
  const cleanDomain = domain.trim();
  const cleanService = service.trim();
  if (!cleanDomain || !cleanService) {
    const de = isGermanLang(resolveCardLang(hass));
    throw new Error(
      de
        ? `Ungültiger Home-Assistant-Dienst „${cleanDomain}.${cleanService}“`
        : `Invalid Home Assistant service "${cleanDomain}.${cleanService}"`,
    );
  }
  if (typeof hass?.callService === "function") {
    if (target) {
      await hass.callService(cleanDomain, cleanService, serviceData, target);
    } else {
      await hass.callService(cleanDomain, cleanService, serviceData);
    }
    return;
  }
  if (typeof hass?.callWS === "function") {
    const msg: HassWebSocketMessage = {
      type: "call_service",
      domain: cleanDomain,
      service: cleanService,
      service_data: serviceData,
    };
    if (target) {
      msg.target = target;
    }
    await hass.callWS(msg);
    return;
  }
  const de = isGermanLang(resolveCardLang(hass));
  throw new Error(
    de
      ? `Home-Assistant-Dienst ${cleanDomain}.${cleanService} kann nicht aufgerufen werden`
      : `Unable to call Home Assistant service ${cleanDomain}.${cleanService}`,
  );
}

function _parseCssRgb(raw: string): readonly [number, number, number] | null {
  const s = raw.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s);
  if (hex) {
    const h = hex[1];
    const full = h.length === 3 ? `${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}` : h;
    return [
      Number.parseInt(full.slice(0, 2), 16),
      Number.parseInt(full.slice(2, 4), 16),
      Number.parseInt(full.slice(4, 6), 16),
    ];
  }
  const rgb = /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/.exec(s);
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null;
}

/** Detect whether the host card is rendered in a dark Home Assistant theme. */
export function detectDarkTheme(
  host: Element | null | undefined,
  hass?: HomeAssistant | null,
): boolean {
  if (typeof hass?.themes?.darkMode === "boolean") {
    return hass.themes.darkMode;
  }
  const win = _resolveTargetWindow(host);
  if (host && win && typeof win.getComputedStyle === "function") {
    const st = win.getComputedStyle(host);
    const bg =
      st.getPropertyValue("--ha-card-background").trim() ||
      st.getPropertyValue("--card-background-color").trim();
    const rgb = bg ? _parseCssRgb(bg) : null;
    if (rgb) {
      return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] < 128;
    }
  }
  return Boolean(win?.matchMedia?.("(prefers-color-scheme: dark)").matches);
}
