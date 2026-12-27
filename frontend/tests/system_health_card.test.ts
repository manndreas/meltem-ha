import { describe, expect, it, vi } from "vitest";

import {
  MeltemSystemHealthCard,
  type SystemHealthCardConfig,
} from "../src/cards/system_health/system-health-card.ts";
import {
  classifyReadGroup,
  formatAgeSeconds,
  formatRelativeAge,
  formatShortDate,
  formatWriteKeyLabel,
  overallSystemHealth,
  partitionReadGroups,
  readGroupLabel,
  successRateTone,
  systemHealthCardTone,
  transportLabelKey,
  unitHasFault,
  unitHealthStatus,
  writeStatusBadge,
} from "../src/cards/system_health/system-health-logic.ts";
import type {
  SystemHealthCumulativeCountersPayload,
  SystemHealthPayload,
  WriteStatusKind,
} from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import type { HomeAssistant } from "../src/types.ts";
import {
  makeSystemHealthPayload as makePayload,
  makeSystemHealthReadGroup as makeReadGroup,
  makeSystemHealthCumulative,
  makeSystemHealthGateway,
  makeSystemHealthUnit as makeUnit,
  makeSystemHealthWriteItem as makeWriteItem,
  TEST_NOW_ISO as NOW_ISO,
  TEST_NOW_MS as NOW_MS,
} from "./helpers/fixtures.ts";
import {
  captureEvents,
  createDeferred,
  type MountedCardWithHass,
  makeMockHass,
  makeSubHass,
  mockCallService,
  mockCallWS,
  mountCard,
  settle,
} from "./helpers/hass.ts";

const CARD_TAG = "mv-test-system-health-card";
const WS_TYPE = "meltem_ventilation/system_health";
const WS_SUB_TYPE = "meltem_ventilation/subscribe_system_health";

defineElementOnce(CARD_TAG, MeltemSystemHealthCard);

function mountHealthCard(
  config: SystemHealthCardConfig | undefined,
  hass: HomeAssistant,
): MountedCardWithHass<MeltemSystemHealthCard>;
function mountHealthCard(
  config?: SystemHealthCardConfig,
  hass?: HomeAssistant | null,
): MeltemSystemHealthCard;
function mountHealthCard(
  config?: SystemHealthCardConfig,
  hass?: HomeAssistant | null,
): MeltemSystemHealthCard {
  return mountCard<MeltemSystemHealthCard>(CARD_TAG, config, hass);
}

function query<T extends Element = HTMLElement>(
  root: ParentNode | MeltemSystemHealthCard,
  selector: string,
): T | null {
  const scope = root instanceof MeltemSystemHealthCard ? root.shadowRoot : root;
  return scope?.querySelector<T>(selector) ?? null;
}

function queryAll<T extends Element = HTMLElement>(
  root: ParentNode | MeltemSystemHealthCard,
  selector: string,
): T[] {
  const scope = root instanceof MeltemSystemHealthCard ? root.shadowRoot : root;
  return Array.from(scope?.querySelectorAll<T>(selector) ?? []);
}

function mustQuery<T extends Element = HTMLElement>(
  root: ParentNode | MeltemSystemHealthCard,
  selector: string,
): T {
  const el = query<T>(root, selector);
  expect(el, `Expected element matching ${selector}`).not.toBeNull();
  if (!el) {
    throw new Error(`Expected element matching ${selector}`);
  }
  return el;
}

function setDocumentHidden(hidden: boolean): void {
  Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
}

function makeResetCumulative(
  overrides: Partial<SystemHealthCumulativeCountersPayload> = {},
): SystemHealthCumulativeCountersPayload {
  return makeSystemHealthCumulative({
    any_enabled: true,
    reset_button_entity_id: "button.gw_reset",
    entities: { gateway_reset_diagnostics: "button.gw_reset" },
    ...overrides,
  });
}

describe("system-health-logic pure helpers", () => {
  it("classifies overall system health, card tones, and success-rate boundaries", () => {
    expect(overallSystemHealth(makePayload({ units: [makeUnit()] }))).toBe("healthy");
    expect(overallSystemHealth(makePayload({ gateway: null }))).toBe("waiting");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit()],
          gateway: makeSystemHealthGateway({ connected: null }),
        }),
      ),
    ).toBe("waiting");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit({ available: false, connectivity: null })],
        }),
      ),
    ).toBe("waiting");
    expect(
      overallSystemHealth(
        makePayload({
          gateway: makeSystemHealthGateway({ connected: false }),
        }),
      ),
    ).toBe("offline");

    // Unit issues and waiting-unit faults/stale flags escalate to attention.
    expect(overallSystemHealth(makePayload({ units: [makeUnit({ error_status: true })] }))).toBe(
      "attention",
    );
    expect(overallSystemHealth(makePayload({ units: [makeUnit({ connectivity: false })] }))).toBe(
      "attention",
    );
    expect(
      overallSystemHealth(makePayload({ units: [makeUnit({ data_health_stale: true })] })),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit({ available: false, connectivity: null, device_fault: true })],
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit({ available: false, connectivity: null, data_health_stale: true })],
        }),
      ),
    ).toBe("attention");

    // Gateway telemetry thresholds trigger attention; zero/non-finite/blank values stay healthy.
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit()],
          gateway: makeSystemHealthGateway({ request_success_rate: 97.5 }),
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit()],
          gateway: makeSystemHealthGateway({ request_success_rate: 80 }),
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit()],
          gateway: makeSystemHealthGateway({ backoff_seconds: 0 }),
        }),
      ),
    ).toBe("healthy");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit()],
          gateway: makeSystemHealthGateway({ backoff_seconds: 0.5 }),
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit()],
          gateway: makeSystemHealthGateway({ consecutive_timeouts: 1 }),
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit()],
          gateway: makeSystemHealthGateway({ reported_device_count: 3 }),
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit()],
          gateway: makeSystemHealthGateway({ last_job_error: "Timeout on slave 2" }),
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit()],
          gateway: makeSystemHealthGateway({
            request_success_rate: Number.NaN,
            reported_device_count: Number.NaN,
            backoff_seconds: Number.POSITIVE_INFINITY,
            consecutive_timeouts: Number.NaN,
            last_job_error: "   ",
          }),
        }),
      ),
    ).toBe("healthy");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit()],
          gateway: makeSystemHealthGateway({
            request_success_rate: Number.NEGATIVE_INFINITY,
            configured_unit_count: Number.NaN,
            backoff_seconds: -0,
            consecutive_timeouts: -2,
            last_job_error: "",
          }),
        }),
      ),
    ).toBe("healthy");

    expect(systemHealthCardTone("offline")).toBe("red");
    expect(systemHealthCardTone("attention")).toBe("amber");
    expect(systemHealthCardTone("waiting")).toBe("blue");
    expect(systemHealthCardTone("healthy")).toBe("green");

    expect(successRateTone(null)).toBe("muted");
    expect(successRateTone(undefined)).toBe("muted");
    expect(successRateTone(Number.NaN)).toBe("muted");
    expect(successRateTone(Number.POSITIVE_INFINITY)).toBe("muted");
    expect(successRateTone(Number.NEGATIVE_INFINITY)).toBe("muted");
    expect(successRateTone(99)).toBe("ok");
    expect(successRateTone(98)).toBe("ok");
    expect(successRateTone(97.9)).toBe("warn");
    expect(successRateTone(94)).toBe("warn");
    expect(successRateTone(90)).toBe("warn");
    expect(successRateTone(89.9)).toBe("error");
    expect(successRateTone(80)).toBe("error");
    expect(successRateTone(0)).toBe("error");
    expect(successRateTone(-0)).toBe("error");
  });

  it("classifies unit faults and primary unit health status", () => {
    expect(unitHasFault(makeUnit())).toBe(false);
    expect(unitHasFault(makeUnit({ error_status: true }))).toBe(true);
    expect(unitHasFault(makeUnit({ device_fault: true }))).toBe(true);
    expect(unitHasFault(makeUnit({ value_error_status: true }))).toBe(true);
    expect(unitHasFault(makeUnit({ rf_comm_status: true }))).toBe(true);

    expect(unitHealthStatus(makeUnit({ connectivity: false }))).toBe("offline");
    expect(unitHealthStatus(makeUnit({ available: false, connectivity: null }))).toBe("unknown");
    expect(unitHealthStatus(makeUnit({ available: false, connectivity: true }))).toBe("offline");
    expect(unitHealthStatus(makeUnit({ data_health_stale: true }))).toBe("stale");
    expect(unitHealthStatus(makeUnit({ error_status: true }))).toBe("fault");
    expect(unitHealthStatus(makeUnit({ device_fault: true }))).toBe("fault");
    expect(unitHealthStatus(makeUnit({ value_error_status: true }))).toBe("fault");
    expect(unitHealthStatus(makeUnit({ rf_comm_status: true }))).toBe("fault");
    expect(unitHealthStatus(makeUnit())).toBe("ok");
  });

  it("classifies read groups and partitions them into issue, waiting, and healthy buckets", () => {
    const rgFresh = makeReadGroup({ group: "flow" });
    const rgRetrying = makeReadGroup({
      group: "temperature",
      consecutive_failures: 2,
      last_error: "Modbus timeout",
    });
    const rgCoreRetryNull = makeReadGroup({
      group: "status",
      stale: null,
      consecutive_failures: 1,
      last_successful_read: null,
      last_error: "Timeout",
    });
    const rgUnsupportedOpt = makeReadGroup({
      group: "rf_signal",
      stale: null,
      consecutive_failures: 1,
      last_successful_read: null,
      last_error: "Illegal data address",
    });
    const rgWaiting = makeReadGroup({
      group: "hours",
      stale: null,
      last_successful_read: null,
      last_attempt: null,
    });
    const rgStale = makeReadGroup({
      group: "filter",
      stale: true,
      consecutive_failures: 3,
      last_error: "Timeout",
    });

    expect(classifyReadGroup(rgFresh)).toEqual({
      state: "fresh",
      tone: "ok",
      isIssue: false,
      isWarnRow: false,
    });
    expect(classifyReadGroup(rgRetrying)).toEqual({
      state: "retrying",
      tone: "warn",
      isIssue: true,
      isWarnRow: true,
    });
    expect(classifyReadGroup(rgCoreRetryNull)).toEqual({
      state: "retrying",
      tone: "warn",
      isIssue: true,
      isWarnRow: true,
    });
    expect(classifyReadGroup(rgUnsupportedOpt)).toEqual({
      state: "unsupported",
      tone: "muted",
      isIssue: false,
      isWarnRow: false,
    });
    expect(classifyReadGroup(rgWaiting)).toEqual({
      state: "waiting",
      tone: "muted",
      isIssue: false,
      isWarnRow: false,
    });
    expect(classifyReadGroup(rgStale)).toEqual({
      state: "stale",
      tone: "warn",
      isIssue: true,
      isWarnRow: true,
    });

    // Edge cases: blank errors, non-finite failure counts, error-only retries, optional diagnostics.
    expect(classifyReadGroup(makeReadGroup({ last_error: "   " })).state).toBe("fresh");
    expect(classifyReadGroup(makeReadGroup({ consecutive_failures: Number.NaN })).state).toBe(
      "fresh",
    );
    expect(classifyReadGroup(makeReadGroup({ last_error: "CRC error" })).state).toBe("retrying");
    expect(
      classifyReadGroup(
        makeReadGroup({
          group: "rf_signal",
          stale: null,
          consecutive_failures: 1,
          last_successful_read: null,
        }),
      ).state,
    ).toBe("unsupported");
    expect(
      classifyReadGroup(
        makeReadGroup({
          group: "rf_signal",
          stale: null,
          consecutive_failures: 1,
          last_error: "Timeout",
        }),
      ).state,
    ).toBe("retrying");
    expect(
      classifyReadGroup(
        makeReadGroup({
          group: "rf_signal",
          stale: null,
          consecutive_failures: 1,
          last_successful_read: null,
          last_attempt: null,
          last_error: "Timeout",
        }),
      ).state,
    ).toBe("retrying");

    const partitioned = partitionReadGroups([
      rgFresh,
      rgRetrying,
      rgCoreRetryNull,
      rgUnsupportedOpt,
      rgWaiting,
      rgStale,
    ]);
    expect(partitioned.issueGroups.map((g) => g.group)).toEqual([
      "temperature",
      "status",
      "filter",
    ]);
    expect(partitioned.waitingGroups.map((g) => g.group)).toEqual(["rf_signal", "hours"]);
    expect(partitioned.healthyGroups.map((g) => g.group)).toEqual(["flow"]);
  });

  it("formats transport types, read groups, write keys, and write status badges in EN & DE", () => {
    expect(transportLabelKey("serial")).toBe("transport_serial");
    expect(transportLabelKey("rtu_over_tcp")).toBe("transport_rtu_over_tcp");
    expect(transportLabelKey("modbus_tcp")).toBe("transport_modbus_tcp");

    expect(readGroupLabel("flow", "en")).toBe("Airflow");
    expect(readGroupLabel("flow_control", "de")).toBe("Modus & Sollwerte");
    expect(readGroupLabel("custom_group", "en")).toBe("custom_group");
    expect(readGroupLabel("toString", "en")).toBe("toString");
    expect(readGroupLabel("constructor", "de")).toBe("constructor");

    expect(formatWriteKeyLabel("airflow_levels", "en")).toBe("Airflow");
    expect(formatWriteKeyLabel("operation_mode", "de")).toBe("Sensorregelung");
    expect(formatWriteKeyLabel("preset_mode", "en")).toBe("Quick mode");
    expect(formatWriteKeyLabel("intensive", "de")).toBe("Intensiv");
    expect(formatWriteKeyLabel("control_setting:humidity_starting_point", "en")).toBe(
      "Setting (Humidity starting point)",
    );
    expect(formatWriteKeyLabel("control_setting:co2_starting_point", "en")).toBe(
      "Setting (CO₂ starting point)",
    );
    expect(formatWriteKeyLabel("control_setting:humidity_min_level", "de")).toBe(
      "Einstellung (Feuchte-Minimalstufe)",
    );
    expect(formatWriteKeyLabel("control_setting:co2_max_level", "de")).toBe(
      "Einstellung (CO₂-Maximalstufe)",
    );
    expect(formatWriteKeyLabel("control_setting:unknown_key", "en")).toBe("Setting (unknown_key)");
    expect(formatWriteKeyLabel("external_input:external_input_level", "de")).toBe(
      "Steuereingang (Schaltstufe)",
    );
    expect(formatWriteKeyLabel("external_input:custom", "de")).toBe("Steuereingang (custom)");
    expect(formatWriteKeyLabel("other_key", "en")).toBe("other_key");

    // Prototype-safe lookups and blank prefixed write keys.
    expect(formatWriteKeyLabel("toString", "en")).toBe("toString");
    expect(formatWriteKeyLabel("control_setting:", "en")).toBe("control_setting:");
    expect(formatWriteKeyLabel("control_setting:   ", "de")).toBe("control_setting:   ");
    expect(formatWriteKeyLabel("external_input:", "en")).toBe("external_input:");
    expect(formatWriteKeyLabel("external_input:   ", "de")).toBe("external_input:   ");
    expect(formatWriteKeyLabel("control_setting:toString", "en")).toBe("Setting (toString)");
    expect(formatWriteKeyLabel("external_input:constructor", "en")).toBe(
      "External input (constructor)",
    );

    expect(writeStatusBadge("confirmed", "en").tone).toBe("ok");
    expect(writeStatusBadge("pending", "en").tone).toBe("info");
    expect(writeStatusBadge("unverifiable", "en").tone).toBe("muted");
    expect(writeStatusBadge("superseded", "de")).toEqual({ label: "Ersetzt", tone: "muted" });
    expect(writeStatusBadge("mismatch", "en").tone).toBe("warn");
    expect(writeStatusBadge("unconfirmed", "en").tone).toBe("warn");
    expect(writeStatusBadge("failed", "en").tone).toBe("error");
    expect(writeStatusBadge("future_status" as WriteStatusKind, "en")).toEqual({
      label: "future_status",
      tone: "muted",
    });
  });

  it("formats relative ages, durations, and short dates with clock-skew and DIN 5008 guards", () => {
    expect(formatRelativeAge(null, NOW_MS, "en")).toBe("—");
    expect(formatRelativeAge(undefined, NOW_MS, "en")).toBe("—");
    expect(formatRelativeAge("   ", NOW_MS, "en")).toBe("—");
    expect(formatRelativeAge("not-a-date", NOW_MS, "en")).toBe("—");
    expect(formatRelativeAge("+275760-09-13T00:00:00.001Z", NOW_MS, "en")).toBe("—");
    expect(formatRelativeAge(NOW_ISO, Number.NaN, "en")).toBe("—");
    expect(formatRelativeAge(NOW_ISO, Number.POSITIVE_INFINITY, "en")).toBe("—");
    expect(formatRelativeAge(NOW_ISO, Number.NEGATIVE_INFINITY, "en")).toBe("—");
    expect(formatRelativeAge(NOW_ISO, 8_640_000_000_000_001, "en")).toBe("—");
    expect(formatRelativeAge(NOW_ISO, -8_640_000_000_000_001, "en")).toBe("—");
    expect(formatRelativeAge("1970-01-01T00:00:00Z", 0, "en")).toBe("just now");
    expect(formatRelativeAge("2026-12-22T19:59:58Z", NOW_MS, "en")).toBe("just now");
    expect(formatRelativeAge("2026-12-22T20:05:00Z", NOW_MS, "en")).toBe("just now");
    expect(formatRelativeAge("2026-12-22T20:05:00Z", NOW_MS, "de")).toBe("gerade eben");
    expect(formatRelativeAge(NOW_ISO, NOW_MS + 4_499, "en")).toBe("just now");
    expect(formatRelativeAge(NOW_ISO, NOW_MS + 4_500, "en")).toBe("5 s ago");
    expect(formatRelativeAge(NOW_ISO, NOW_MS + 4_500, "de")).toBe("vor 5\u00a0s");
    expect(formatRelativeAge("2026-12-22T19:59:30Z", NOW_MS, "en")).toBe("30 s ago");
    expect(formatRelativeAge(NOW_ISO, NOW_MS + 59_500, "en")).toBe("1 min ago");
    expect(formatRelativeAge("2026-12-22T19:55:00Z", NOW_MS, "de")).toBe("vor 5\u00a0Min.");
    expect(formatRelativeAge(NOW_ISO, NOW_MS + 3_599_500, "de")).toBe("vor 1\u00a0Std.");
    expect(formatRelativeAge("2026-12-22T17:00:00Z", NOW_MS, "en")).toBe("3 h ago");
    expect(formatRelativeAge(NOW_ISO, NOW_MS + 86_399_500, "en")).toBe("1 d ago");
    expect(formatRelativeAge("2026-12-20T20:00:00Z", NOW_MS, "de")).toBe("vor 2\u00a0T.");
    expect(formatRelativeAge(NOW_ISO, NOW_MS + 1_234 * 86_400_000, "en")).toBe("1,234 d ago");
    expect(formatRelativeAge(NOW_ISO, NOW_MS + 1_234 * 86_400_000, "de")).toBe("vor 1.234\u00a0T.");

    expect(formatAgeSeconds(null, "en")).toBe("—");
    expect(formatAgeSeconds(undefined, "en")).toBe("—");
    expect(formatAgeSeconds(Number.NaN, "en")).toBe("—");
    expect(formatAgeSeconds(Number.POSITIVE_INFINITY, "en")).toBe("—");
    expect(formatAgeSeconds(Number.NEGATIVE_INFINITY, "en")).toBe("—");
    expect(formatAgeSeconds(-5, "en")).toBe("—");
    expect(formatAgeSeconds(-0.1, "en")).toBe("—");
    expect(formatAgeSeconds(0, "en")).toBe("0 s");
    expect(formatAgeSeconds(-0, "de")).toBe("0\u00a0s");
    expect(formatAgeSeconds(15, "en")).toBe("15 s");
    expect(formatAgeSeconds(59.4, "en")).toBe("59 s");
    expect(formatAgeSeconds(59.5, "en")).toBe("1 min");
    expect(formatAgeSeconds(180, "en")).toBe("3 min");
    expect(formatAgeSeconds(180, "de")).toBe("3\u00a0Min.");
    expect(formatAgeSeconds(3599.5, "de")).toBe("1\u00a0Std.");
    expect(formatAgeSeconds(7200, "en")).toBe("2 h");
    expect(formatAgeSeconds(7200, "de")).toBe("2\u00a0Std.");
    expect(formatAgeSeconds(86_399.5, "en")).toBe("1 d");
    expect(formatAgeSeconds(172_800, "en")).toBe("2 d");
    expect(formatAgeSeconds(172_800, "de")).toBe("2\u00a0T.");
    expect(formatAgeSeconds(1_234 * 86_400, "en")).toBe("1,234 d");
    expect(formatAgeSeconds(1_234 * 86_400, "de")).toBe("1.234\u00a0T.");

    expect(formatShortDate(null, "en")).toBe("—");
    expect(formatShortDate(undefined, "en")).toBe("—");
    expect(formatShortDate("   ", "en")).toBe("—");
    expect(formatShortDate("invalid", "en")).toBe("—");
    expect(formatShortDate("+275760-09-13T00:00:00.001Z", "en")).toBe("—");
    expect(formatShortDate("1970-01-01T00:00:00Z", "en")).toContain("1970");
    expect(formatShortDate(NOW_ISO, "de")).toContain("2026");
  });
});

describe("MeltemSystemHealthCard DOM & interactions", () => {
  it("renders skeleton while loading and calm empty states for missing gateway or found=false", async () => {
    const pending = createDeferred<SystemHealthPayload>();
    const pendingCall = mockCallWS(() => pending.promise);

    const card = mountHealthCard({
      show_header: true,
      room_navigation_enabled: true,
    });
    card.hass = makeMockHass({ callWS: pendingCall });
    await card.updateComplete;

    expect(pendingCall).toHaveBeenCalledWith({ type: WS_TYPE, language: "en" });
    expect(mustQuery(card, "ha-card").classList.contains("is-chrome-state")).toBe(true);
    const skeleton = mustQuery(card, ".mv-skeleton");
    expect(skeleton.getAttribute("aria-busy")).toBe("true");
    expect(skeleton.getAttribute("aria-label")).toBe("Loading…");

    pending.resolve(makePayload({ found: false, gateway: null, units: [] }));
    await vi.waitFor(() => {
      expect(mustQuery(card, "ha-card").classList.contains("is-chrome-state")).toBe(true);
      expect(query(card, ".mv-empty-state")).not.toBeNull();
    });
    card.remove();

    // `found: true` with `gateway: null` also renders calm empty state and handles watch-key updates.
    const noGatewayHass = makeMockHass({
      states: { "button.gw_reset": { state: "unknown" } },
      callWS: async () =>
        makePayload({
          found: true,
          gateway: null,
          units: [],
          cumulative: makeResetCumulative(),
        }),
    });
    const noGatewayCard = mountHealthCard({ show_header: true }, noGatewayHass);
    await vi.waitFor(() => {
      expect(query(noGatewayCard, ".mv-empty-state")).not.toBeNull();
    });
    noGatewayCard.hass = {
      ...noGatewayCard.hass,
      states: { "button.gw_reset": { state: "2026-12-22T20:00:01Z" } },
    };
    await vi.waitFor(() => {
      expect(noGatewayHass.callWS).toHaveBeenCalledTimes(2);
    });
  });

  it("renders error state and recovers cleanly on Retry", async () => {
    let fail = true;
    const callWS = mockCallWS(async () => {
      if (fail) throw new Error("Gateway WS down");
      return makePayload();
    });
    const hass = makeMockHass({ callWS });

    const card = mountHealthCard({ show_header: false }, hass);
    await vi.waitFor(() => {
      expect(mustQuery(card, "ha-card").classList.contains("is-chrome-state")).toBe(true);
      expect(mustQuery(card, ".mv-error-box").textContent).toContain("Gateway WS down");
    });

    fail = false;
    mustQuery<HTMLButtonElement>(card, ".mv-error-box .mv-retry-btn").click();
    await vi.waitFor(() => {
      expect(query(card, ".mv-error-box")).toBeNull();
      expect(query(card, ".sh-kpi-grid")).not.toBeNull();
      expect(query(card, ".mv-card-header")).toBeNull();
      expect(mustQuery(card, "ha-card").classList.contains("tone-amber")).toBe(true);
    });
    expect(callWS).toHaveBeenCalledTimes(2);
    expect(callWS).toHaveBeenNthCalledWith(1, { type: WS_TYPE, language: "en" });
    expect(callWS).toHaveBeenNthCalledWith(2, { type: WS_TYPE, language: "en" });
    expect(card.hass).toBe(hass);
  });

  it("renders gateway diagnostics, opt-in chips, expandable unit health, cumulative disclosure, and admin links in German", async () => {
    const payload = makePayload({
      language: "de",
      gateway: makeSystemHealthGateway({
        connection_type: "rtu_over_tcp",
        reported_device_count: 3,
        uptime_days: 12.4,
        rf_load_current_hour: 0.45,
        rf_messages_current_hour: 42,
        backoff_seconds: 30,
        consecutive_timeouts: 2,
        last_job_error: "Timeout on slave 3",
        entities: {
          ...makeSystemHealthGateway().entities,
          gateway_uptime: "sensor.gw_uptime",
          gateway_rf_load_current_hour: "sensor.gw_rf_load",
          gateway_rf_messages_current_hour: "sensor.gw_rf_msgs",
        },
      }),
    });

    const card = mountHealthCard({
      show_header: true,
      room_navigation_enabled: true,
    });
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    const nav = captureEvents(window, "location-changed");

    card.hass = makeMockHass({
      language: "de",
      states: {
        "binary_sensor.gw_conn": { state: "on" },
        "binary_sensor.living_conn": { state: "on" },
        "binary_sensor.living_health": { state: "off" },
      },
      callWS: async () => payload,
    });

    await vi.waitFor(() => {
      expect(mustQuery(card, ".mv-card-title").textContent?.trim()).toBe("System- & Modbus-Status");
    });

    // Optional chips (3 entity buttons + 2 warning spans) & callout render cleanly.
    expect(queryAll(card, ".sh-chip-row .mv-chip")).toHaveLength(5);
    const optChipButtons = queryAll<HTMLButtonElement>(card, ".sh-chip-row button.mv-chip");
    expect(optChipButtons).toHaveLength(3);
    for (const btn of optChipButtons) btn.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.gw_rf_load",
      "sensor.gw_rf_msgs",
      "sensor.gw_uptime",
    ]);
    expect(mustQuery(card, ".mv-alert-row.sh-callout").textContent).toContain("Timeout on slave 3");

    // Clicking gateway connectivity pill and KPI opens more-info.
    mustQuery<HTMLButtonElement>(card, ".sh-gateway-head-badges button").click();
    mustQuery<HTMLButtonElement>(card, "button.mv-kpi-tile").click();
    expect(moreInfo.events.map((e) => e.entityId)).toContain("binary_sensor.gw_conn");
    expect(moreInfo.events.map((e) => e.entityId)).toContain("sensor.gw_devices");

    // Expand both units to verify read groups, writes, writes_none, and detail actions.
    const unitSummaries = queryAll<HTMLButtonElement>(card, ".sh-unit-summary");
    expect(unitSummaries).toHaveLength(2);
    expect(unitSummaries[0].hasAttribute("aria-label")).toBe(false);
    expect(unitSummaries[1].hasAttribute("aria-label")).toBe(false);
    unitSummaries[0].click();
    unitSummaries[1].click();
    await card.updateComplete;

    expect(queryAll(card, ".sh-unit-details")).toHaveLength(2);
    expect(unitSummaries[0].getAttribute("aria-controls")).toBe("sh-unit-panel-slave_2");
    expect(query(card, "#sh-unit-panel-slave_2")).not.toBeNull();
    expect(mustQuery(card, ".sh-unit-details .sh-hint").textContent).toContain(
      "Keine aktuellen Befehlsrückmeldungen",
    );
    expect(queryAll(card, ".sh-write-row")).toHaveLength(2);
    expect(mustQuery(card, ".sh-write-err").textContent).toContain("Write refused");

    // Click Open room & Device page links + admin footer quick links.
    const detailLinks = queryAll<HTMLAnchorElement>(card, ".sh-detail-actions a");
    expect(detailLinks).toHaveLength(4);
    detailLinks[0].click();
    expect(window.location.pathname).toBe("/room-slave-2");
    detailLinks[1].click();
    expect(window.location.pathname).toBe("/config/devices/device/dev_2");

    // Cmd-click does not hijack default browser navigation.
    const metaClick = new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true });
    mustQuery<HTMLAnchorElement>(card, ".sh-links-footer a").dispatchEvent(metaClick);
    expect(metaClick.defaultPrevented).toBe(false);

    const footerLinks = queryAll<HTMLAnchorElement>(card, ".sh-links-footer a");
    expect(footerLinks).toHaveLength(3);
    footerLinks[0].click();
    expect(window.location.pathname).toBe("/config/integrations/integration/meltem_ventilation");
    footerLinks[1].click();
    expect(window.location.pathname).toBe("/config/repairs");
    footerLinks[2].click();
    expect(window.location.pathname).toBe("/config/devices/device/dev_gw");
    expect(nav.events).toHaveLength(5);

    unitSummaries[0].click();
    await card.updateComplete;
    expect(queryAll(card, ".sh-unit-details")).toHaveLength(1);

    // Expand cumulative disclosure when disabled -> calm opt-in hint + gateway link navigation.
    mustQuery<HTMLButtonElement>(card, ".mv-disclosure-btn").click();
    await card.updateComplete;
    expect(mustQuery(card, ".mv-disclosure-body .sh-hint").textContent).toContain(
      "standardmäßig deaktiviert",
    );
    mustQuery<HTMLAnchorElement>(card, ".mv-disclosure-body a").click();
    expect(nav.events).toHaveLength(6);
    expect(window.location.pathname).toBe("/config/devices/device/dev_gw");
  });

  it("displays enabled cumulative counters and confirms or cancels counter reset via button.press", async () => {
    let shouldFail = false;
    const callService = mockCallService(async () => {
      if (shouldFail) throw new Error("Reset failed");
    });
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");

    const payload = makePayload({
      cumulative: makeResetCumulative({
        period_started_at: "2026-12-20T10:00:00Z",
        modbus_attempts_total: 4520,
        modbus_failures_total: 3,
        link_recycles_total: 0,
        failed_read_groups_total: 1,
        write_issues_total: 0,
        entities: {
          gateway_modbus_attempts_total: "sensor.gw_attempts",
          gateway_modbus_failures_total: "sensor.gw_failures",
          gateway_link_recycles_total: "sensor.gw_recycles",
          gateway_failed_read_groups_total: "sensor.gw_read_fail",
          gateway_write_issues_total: "sensor.gw_write_issues",
          gateway_reset_diagnostics: "button.gw_reset",
        },
      }),
    });

    const card = mountHealthCard(
      { show_header: true, default_expand_diagnostics: true },
      makeMockHass({ callWS: async () => payload, callService }),
    );

    await vi.waitFor(() => {
      expect(queryAll(card, ".sh-cum-grid .mv-kpi-tile")).toHaveLength(5);
    });
    expect(mustQuery(card, ".sh-cum-grid .mv-kpi-val").textContent?.trim()).toBe("4,520");

    // Opening and cancelling confirm bar must not invoke service.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    expect(query(card, ".mv-confirm-bar")).not.toBeNull();

    mustQuery<HTMLButtonElement>(card, ".sh-confirm-cancel").click();
    await card.updateComplete;
    expect(query(card, ".mv-confirm-bar")).toBeNull();
    expect(callService).not.toHaveBeenCalled();

    // Confirming calls button.press, closes confirm bar, and emits success toast.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-confirm-submit").click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "button",
        "press",
        {},
        { entity_id: "button.gw_reset" },
      );
      expect(query(card, ".mv-confirm-bar")).toBeNull();
    });
    expect(toasts.events.map((e) => e.message)).toEqual(["Cumulative diagnostic counters reset"]);

    // Failure keeps confirm bar open, re-enables submit button, and emits error toast.
    toasts.clear();
    shouldFail = true;
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    const submitBtn = mustQuery<HTMLButtonElement>(card, ".sh-confirm-submit");
    submitBtn.click();
    await vi.waitFor(() => {
      expect(toasts.events.map((e) => e.message)).toEqual(["Reset failed"]);
    });
    await card.updateComplete;
    expect(callService).toHaveBeenCalledTimes(2);
    expect(query(card, ".mv-confirm-bar")).not.toBeNull();
    expect(mustQuery<HTMLButtonElement>(card, ".sh-confirm-submit").disabled).toBe(false);
  });

  it("handles collapsible healthy read groups, hidden admin links, and offline gateway states", async () => {
    const manyGroups = ["flow", "flow_control", "status", "temperature", "air_quality"].map(
      (group) => makeReadGroup({ group }),
    );

    const healthyCard = mountHealthCard(
      { show_header: true },
      makeMockHass({
        callWS: async () =>
          makePayload({
            units: [makeUnit({ read_groups: manyGroups })],
            integration_url: null,
            repairs_url: null,
            gateway: makeSystemHealthGateway({ device_url: null }),
          }),
      }),
    );

    await vi.waitFor(() => {
      expect(query(healthyCard, ".sh-unit-summary")).not.toBeNull();
    });
    expect(query(healthyCard, ".sh-links-footer")).toBeNull();
    expect(mustQuery(healthyCard, "ha-card").classList.contains("tone-green")).toBe(true);

    mustQuery<HTMLButtonElement>(healthyCard, ".sh-unit-summary").click();
    await healthyCard.updateComplete;
    expect(queryAll(healthyCard, ".sh-group-row")).toHaveLength(0);
    const toggleBtn = mustQuery<HTMLButtonElement>(healthyCard, ".sh-groups-toggle");
    const toggleChevron = mustQuery(toggleBtn, ".mv-disclosure-chevron");
    expect(toggleBtn.textContent).toContain("Show all 5 groups");
    expect(toggleBtn.getAttribute("aria-expanded")).toBe("false");
    expect(toggleBtn.hasAttribute("aria-controls")).toBe(false);
    expect(toggleChevron.getAttribute("icon")).toBe("mdi:chevron-down");
    expect(toggleChevron.classList.contains("is-open")).toBe(false);
    toggleBtn.click();
    await healthyCard.updateComplete;
    expect(queryAll(healthyCard, ".sh-group-row")).toHaveLength(5);
    expect(toggleBtn.textContent).toContain("Hide healthy groups");
    expect(toggleBtn.getAttribute("aria-expanded")).toBe("true");
    expect(toggleBtn.getAttribute("aria-controls")).toBe("sh-unit-groups-slave_2");
    expect(toggleChevron.getAttribute("icon")).toBe("mdi:chevron-down");
    expect(toggleChevron.classList.contains("is-open")).toBe(true);
    toggleBtn.click();
    await healthyCard.updateComplete;
    expect(queryAll(healthyCard, ".sh-group-row")).toHaveLength(0);
    expect(toggleChevron.classList.contains("is-open")).toBe(false);
    healthyCard.remove();

    // Offline gateway with configured units highlights both Units and Last-answer KPIs in error tone.
    const offlineUnitsCard = mountHealthCard(
      { show_header: true },
      makeMockHass({
        callWS: async () =>
          makePayload({
            units: [makeUnit({ available: false, connectivity: false })],
            gateway: makeSystemHealthGateway({
              connected: false,
              configured_unit_count: 2,
              available_unit_count: 0,
              mean_response_time_ms: null,
              request_success_rate: null,
              last_answer_iso: null,
              entities: {},
            }),
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(query(offlineUnitsCard, ".sh-kpi-grid")).not.toBeNull();
    });
    const offlineTiles = queryAll(offlineUnitsCard, ".sh-kpi-grid .mv-kpi-tile");
    expect(offlineTiles[0].classList.contains("is-error")).toBe(true);
    expect(query(offlineTiles[0], ".sh-kpi-dot.error")).not.toBeNull();
    expect(offlineTiles[3].classList.contains("is-error")).toBe(true);
    expect(mustQuery(offlineUnitsCard, "ha-card").classList.contains("tone-red")).toBe(true);
    offlineUnitsCard.remove();

    // 0 units keeps gateway telemetry visible and renders calm empty state in units column.
    const zeroUnitsCard = mountHealthCard(
      { show_header: true },
      makeMockHass({
        callWS: async () =>
          makePayload({
            units: [],
            integration_url: null,
            repairs_url: null,
            gateway: makeSystemHealthGateway({
              connected: false,
              configured_unit_count: 0,
              available_unit_count: 0,
              mean_response_time_ms: null,
              request_success_rate: null,
              last_answer_iso: null,
              device_url: null,
              entities: {},
            }),
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(query(zeroUnitsCard, ".sh-kpi-grid")).not.toBeNull();
    });
    expect(mustQuery(zeroUnitsCard, ".mv-card-header .mv-chip.is-error").textContent).toContain(
      "Gateway offline",
    );
    expect(mustQuery(zeroUnitsCard, "ha-card").classList.contains("tone-red")).toBe(true);
    expect(query(zeroUnitsCard, ".mv-empty-state")).not.toBeNull();
  });

  it("handles fault drill-downs, retrying/unsupported groups, muted group summaries, and action fallbacks", async () => {
    const payload = makePayload({
      gateway: makeSystemHealthGateway({
        connected: null,
        available_unit_count: 1,
        configured_unit_count: 2,
        request_success_rate: 99,
        uptime_days: 5.0,
        rf_load_current_hour: 0.25,
        rf_messages_current_hour: 10,
        entities: { gateway_connectivity: "binary_sensor.gw_conn" },
      }),
      units: [
        makeUnit({
          key: "slave_2",
          name: "Living Room",
          error_status: true,
          device_fault: true,
          value_error_status: true,
          rf_comm_status: true,
          rf_signal_strength: -52,
          rf_last_seen_age_seconds: 40,
          read_groups: [
            makeReadGroup({
              group: "flow",
              consecutive_failures: 2,
              last_error: "Transient timeout",
            }),
            makeReadGroup({
              group: "rf_signal",
              stale: null,
              consecutive_failures: 1,
              last_successful_read: null,
              last_error: "Illegal data address",
            }),
          ],
          entities: {
            connectivity: "binary_sensor.living_conn",
            data_health: "binary_sensor.living_health",
            last_successful_update: "sensor.living_last_ok",
            error_status: "binary_sensor.living_error",
            device_fault: "binary_sensor.living_dev_fault",
            value_error_status: "binary_sensor.living_val_err",
            rf_comm_status: "binary_sensor.living_rf_comm",
            rf_signal_strength: "sensor.living_rssi",
            rf_last_seen_age_seconds: "sensor.living_rf_age",
          },
        }),
        makeUnit({
          key: "slave_3",
          name: "Hallway",
          slave: 3,
          navigation_path: "",
          device_url: "/config/devices/device/dev_3",
          read_groups: [
            makeReadGroup({ group: "flow" }),
            makeReadGroup({
              group: "hours",
              stale: null,
              last_successful_read: null,
              last_attempt: null,
            }),
          ],
          entities: {},
        }),
      ],
    });

    const card = mountHealthCard();
    card.setConfig(undefined);

    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    card.hass = makeMockHass({ callWS: async () => payload });

    await vi.waitFor(() => {
      expect(query(card, ".sh-kpi-grid")).not.toBeNull();
    });

    const gwChips = queryAll(card, ".sh-col-gateway .sh-chip-row .mv-chip");
    expect(gwChips).toHaveLength(3);
    expect(gwChips.every((el) => el.tagName === "SPAN")).toBe(true);

    const unitsKpi = mustQuery(card, ".sh-kpi-grid .mv-kpi-tile");
    expect(unitsKpi.classList.contains("is-warn")).toBe(true);
    expect(query(unitsKpi, ".sh-kpi-dot.warn")).not.toBeNull();

    const summaries = queryAll<HTMLButtonElement>(card, ".sh-unit-summary");
    expect(summaries).toHaveLength(2);
    expect(queryAll(summaries[0], ".mv-chip.is-compact").map((b) => b.textContent?.trim())).toEqual(
      ["Fault"],
    );

    summaries[0].click();
    summaries[1].click();
    await card.updateComplete;

    const [livingDetails, hallwayDetails] = queryAll(card, ".sh-unit-details");
    const unitChipBtns = queryAll<HTMLButtonElement>(livingDetails, ".sh-chip-row button");
    expect(unitChipBtns).toHaveLength(9);
    for (const btn of unitChipBtns) btn.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(
      expect.arrayContaining([
        "binary_sensor.living_error",
        "binary_sensor.living_dev_fault",
        "binary_sensor.living_val_err",
        "binary_sensor.living_rf_comm",
        "binary_sensor.living_conn",
        "binary_sensor.living_health",
        "sensor.living_last_ok",
        "sensor.living_rssi",
        "sensor.living_rf_age",
      ]),
    );

    const groupRows = queryAll(livingDetails, ".sh-group-row");
    expect(groupRows).toHaveLength(2);
    expect(groupRows[0].classList.contains("is-warn")).toBe(true);
    expect(groupRows[0].textContent).toContain("Retrying");
    expect(groupRows[1].classList.contains("is-warn")).toBe(false);
    expect(groupRows[1].textContent).toContain("Unsupported");

    const openDetailsBtn = mustQuery<HTMLButtonElement>(
      livingDetails,
      ".sh-detail-actions button.mv-btn-secondary",
    );
    expect(openDetailsBtn.textContent).toContain("Open details");
    openDetailsBtn.click();
    expect(moreInfo.events.at(-1)?.entityId).toBe("binary_sensor.living_conn");

    // Unit with 0 issues + waiting group uses muted summary chip; device-only action omits Open details.
    const hallwaySummaryChip = mustQuery(hallwayDetails, ".sh-groups-head-right .mv-chip");
    expect(hallwaySummaryChip.textContent?.trim()).toBe("1/2 fresh");
    expect(hallwaySummaryChip.classList.contains("is-ok")).toBe(false);
    expect(hallwaySummaryChip.classList.contains("is-warn")).toBe(false);
    expect(query(hallwayDetails, ".sh-detail-actions button")).toBeNull();
    const hallwayLinks = queryAll<HTMLAnchorElement>(hallwayDetails, ".sh-detail-actions a");
    expect(hallwayLinks).toHaveLength(1);
    expect(hallwayLinks[0].getAttribute("href")).toBe("/config/devices/device/dev_3");
  });

  it("supports Escape/focus on reset confirm, pending double-click guard, and fallback refresh on reset", async () => {
    const pendingReset = createDeferred<void>();
    const callService = mockCallService(() => pendingReset.promise);
    const callWS = mockCallWS(async () =>
      makePayload({
        units: [makeUnit()],
        cumulative: makeResetCumulative(),
      }),
    );

    const card = mountHealthCard(
      { show_header: true, default_expand_diagnostics: true },
      makeMockHass({ callWS, callService }),
    );

    await vi.waitFor(() => {
      expect(query(card, ".sh-reset-trigger")).not.toBeNull();
    });
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(mustQuery(card, ".mv-disclosure-body .sh-hint").textContent).toContain(
      "No cumulative counter sensors",
    );

    // Escape dismisses confirm bar and restores focus onto reset trigger.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    const confirmBar = mustQuery(card, ".mv-confirm-bar");
    expect(confirmBar.getAttribute("role")).toBe("region");
    confirmBar.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(query(card, ".mv-confirm-bar")).toBeNull();
    expect(card.shadowRoot?.activeElement?.classList.contains("sh-reset-trigger")).toBe(true);

    // Pending reset disables buttons, ignores double-click & Escape, then triggers fallback WS refresh.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    const submitBtn = mustQuery<HTMLButtonElement>(card, ".sh-confirm-submit");
    submitBtn.click();
    await card.updateComplete;
    expect(submitBtn.disabled).toBe(true);
    submitBtn.click();
    expect(callService).toHaveBeenCalledTimes(1);
    mustQuery(card, ".mv-confirm-bar").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await card.updateComplete;
    expect(query(card, ".mv-confirm-bar")).not.toBeNull();

    pendingReset.resolve();
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledTimes(2);
      expect(query(card, ".mv-confirm-bar")).toBeNull();
    });

    // Closing cumulative disclosure clears an open confirm bar and honors user toggle.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    expect(query(card, ".mv-confirm-bar")).not.toBeNull();
    mustQuery<HTMLButtonElement>(card, ".mv-disclosure-btn").click();
    await card.updateComplete;
    expect(query(card, ".mv-disclosure-body")).toBeNull();
  });

  it("refreshes on watched entity changes, recovers from post-load errors, and ticks relative ages with visibility pause", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW_MS);

    let shouldFailWs = false;
    const callWS = mockCallWS(async () => {
      if (shouldFailWs) throw new Error("Refresh timeout");
      return makePayload({
        units: [
          makeUnit({
            last_successful_update: "2026-12-22T19:59:55Z",
            entities: {
              connectivity: "binary_sensor.living_conn",
              data_health: "binary_sensor.living_health",
              error_status: "binary_sensor.living_error",
            },
          }),
        ],
      });
    });

    const card = mountHealthCard(
      { show_header: true },
      makeMockHass({
        states: { "binary_sensor.living_error": { state: "off" } },
        callWS,
      }),
    );

    await vi.waitFor(() => {
      expect(query(card, ".sh-unit-summary")).not.toBeNull();
    });

    // Watched entity change triggers fallback refresh; post-load error banner recovers on Retry.
    shouldFailWs = true;
    card.hass = {
      ...card.hass,
      states: { "binary_sensor.living_error": { state: "on" } },
    };
    await vi.waitFor(() => {
      expect(mustQuery(card, ".sh-post-error .mv-error-box").textContent).toContain(
        "Refresh timeout",
      );
    });
    shouldFailWs = false;
    mustQuery<HTMLButtonElement>(card, ".sh-post-error .mv-retry-btn").click();
    await vi.waitFor(() => {
      expect(query(card, ".sh-post-error")).toBeNull();
    });

    // 10s interval ticks pause while document is hidden and immediately refresh on visibilitychange.
    mustQuery<HTMLButtonElement>(card, ".sh-unit-summary").click();
    await card.updateComplete;
    vi.advanceTimersByTime(10_000);
    await card.updateComplete;
    expect(mustQuery(card, ".sh-unit-details").textContent).toContain("15 s ago");

    setDocumentHidden(true);
    vi.advanceTimersByTime(50_000);
    await card.updateComplete;
    expect(mustQuery(card, ".sh-unit-details").textContent).toContain("15 s ago");

    setDocumentHidden(false);
    document.dispatchEvent(new Event("visibilitychange"));
    await card.updateComplete;
    expect(mustQuery(card, ".sh-unit-details").textContent).toContain("1 min ago");
  });

  it("handles subscribeMessage push updates and waiting-to-offline transitions", async () => {
    const { hass, push, unsubscribe, subscribeMessage } = makeSubHass(
      makePayload({
        gateway: makeSystemHealthGateway({ connected: null }),
        units: [makeUnit()],
      }),
    );

    const card = mountHealthCard({ show_header: true }, hass);

    await vi.waitFor(() => {
      expect(mustQuery(card, ".mv-card-header .mv-chip.is-info").textContent).toContain(
        "Waiting for data",
      );
    });
    expect(subscribeMessage).toHaveBeenCalledWith(expect.any(Function), {
      type: WS_SUB_TYPE,
      language: "en",
    });
    expect(mustQuery(card, "ha-card").classList.contains("tone-blue")).toBe(true);

    push(
      makePayload({
        gateway: makeSystemHealthGateway({ connected: false, available_unit_count: 0 }),
        units: [makeUnit({ connectivity: false, available: false })],
      }),
    );
    await vi.waitFor(() => {
      expect(mustQuery(card, "ha-card").classList.contains("tone-red")).toBe(true);
    });
    expect(mustQuery(card, ".sh-kpi-grid .mv-kpi-tile").classList.contains("is-error")).toBe(true);

    card.remove();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("hides disabled cumulative disclosure for non-admins and preserves read-only counters across setConfig", async () => {
    // Non-admin (device_url: null) with any_enabled=false hides cumulative disclosure completely.
    const hiddenCard = mountHealthCard(
      { show_header: true },
      makeMockHass({
        callWS: async () =>
          makePayload({
            integration_url: null,
            repairs_url: null,
            gateway: makeSystemHealthGateway({ device_url: null }),
            cumulative: makeSystemHealthCumulative(),
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(query(hiddenCard, ".sh-kpi-grid")).not.toBeNull();
    });
    expect(query(hiddenCard, ".mv-disclosure")).toBeNull();
    hiddenCard.remove();

    // Non-admin with any_enabled=true sees read-only counters without reset trigger.
    const readOnlyCard = mountHealthCard(
      { show_header: true, default_expand_diagnostics: false },
      makeMockHass({
        callWS: async () =>
          makePayload({
            integration_url: null,
            repairs_url: null,
            gateway: makeSystemHealthGateway({ device_url: null }),
            cumulative: makeSystemHealthCumulative({
              any_enabled: true,
              period_started_at: "2026-12-01T00:00:00Z",
              modbus_attempts_total: 1200,
              modbus_failures_total: 3,
              link_recycles_total: 1,
              failed_read_groups_total: 2,
              write_issues_total: 0,
            }),
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(query(readOnlyCard, ".mv-disclosure-btn")).not.toBeNull();
    });

    mustQuery<HTMLButtonElement>(readOnlyCard, ".mv-disclosure-btn").click();
    await readOnlyCard.updateComplete;
    expect(query(readOnlyCard, ".sh-cum-grid")).not.toBeNull();
    expect(query(readOnlyCard, ".sh-reset-trigger")).toBeNull();

    // Display-only setConfig preserves manual expansion; changing default_expand_diagnostics updates it.
    readOnlyCard.setConfig({ show_header: false, default_expand_diagnostics: false });
    await readOnlyCard.updateComplete;
    expect(query(readOnlyCard, ".mv-disclosure-body")).not.toBeNull();
    readOnlyCard.setConfig({ show_header: false, default_expand_diagnostics: true });
    await readOnlyCard.updateComplete;
    expect(query(readOnlyCard, ".mv-disclosure-body")).not.toBeNull();
  });

  it("renders >4 mixed read groups and dual/offline/unknown unit badges accurately", async () => {
    const mixedGroups = [
      makeReadGroup({
        group: "flow",
        stale: true,
        consecutive_failures: 3,
        last_error: "Timeout",
      }),
      makeReadGroup({
        group: "temperature",
        consecutive_failures: 2,
        last_error: "Retry",
      }),
      ...["flow_control", "status", "air_quality", "filter"].map((group) =>
        makeReadGroup({ group }),
      ),
    ];

    const card = mountHealthCard(
      { show_header: true },
      makeMockHass({
        callWS: async () =>
          makePayload({
            units: [
              makeUnit({
                key: "slave_2",
                name: "Dual Fault Stale",
                error_status: true,
                data_health_stale: true,
                read_groups: mixedGroups,
              }),
              makeUnit({
                key: "slave_3",
                name: "Offline Unit",
                available: false,
                connectivity: false,
              }),
              makeUnit({
                key: "slave_4",
                name: "Unknown Unit",
                available: false,
                connectivity: null,
              }),
            ],
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(queryAll(card, ".sh-unit-summary")).toHaveLength(3);
    });

    const summaryEls = queryAll<HTMLButtonElement>(card, ".sh-unit-summary");
    expect(
      queryAll(summaryEls[0], ".mv-chip.is-compact").map((el) => el.textContent?.trim()),
    ).toEqual(["Stale", "Fault"]);
    expect(summaryEls[1].textContent).toContain("Offline");
    expect(summaryEls[2].textContent).toContain("Unknown");

    // >4 mixed groups: 2 issue groups shown immediately; 4 healthy groups behind toggle button.
    summaryEls[0].click();
    await card.updateComplete;
    expect(queryAll(card, ".sh-group-row")).toHaveLength(2);
    expect(mustQuery(card, ".sh-groups-toggle").textContent).toContain("Show all 6 groups");
  });

  it("guards reset lifecycle when reset entity disappears, on empty rejection in German, and on disconnect mid-flight", async () => {
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const pendingReset = createDeferred<void>();
    let resetAttempt = 0;
    const callService = mockCallService(() => {
      resetAttempt += 1;
      if (resetAttempt === 1) {
        return Promise.reject({});
      }
      return pendingReset.promise;
    });

    const withResetPayload = makePayload({
      language: "de",
      cumulative: makeResetCumulative({
        modbus_attempts_total: 10,
        modbus_failures_total: 0,
        link_recycles_total: 0,
        failed_read_groups_total: 0,
        write_issues_total: 0,
      }),
    });
    const { hass, push } = makeSubHass(withResetPayload, { callService });
    const card = mountHealthCard(
      { show_header: true, default_expand_diagnostics: true, language: "de" },
      hass,
    );

    await vi.waitFor(() => {
      expect(query(card, ".sh-reset-trigger")).not.toBeNull();
    });

    // Pushing payload without reset_button_entity_id clears an open confirm bar.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    expect(query(card, ".mv-confirm-bar")).not.toBeNull();
    push({
      ...withResetPayload,
      cumulative: { ...withResetPayload.cumulative, reset_button_entity_id: null },
    });
    await card.updateComplete;
    expect(query(card, ".mv-confirm-bar")).toBeNull();

    // Restoring reset button; rejecting with empty object emits German fallback toast.
    push(withResetPayload);
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-confirm-submit").click();
    await vi.waitFor(() => {
      expect(toasts.events.map((e) => e.message)).toContain("Unbekannter Fehler");
    });

    // Disconnecting mid-flight suppresses late rejection toast cleanly.
    toasts.clear();
    mustQuery<HTMLButtonElement>(card, ".sh-confirm-submit").click();
    await card.updateComplete;
    card.remove();
    pendingReset.reject(new Error("late failure"));
    await settle(card);
    expect(toasts.events).toEqual([]);
  });

  it("uses phrasing <span> inside button.sh-unit-summary and keeps persistent live callout regions mounted", async () => {
    const healthyPayload = makePayload({
      gateway: makeSystemHealthGateway({ last_job_error: null }),
      units: [makeUnit({ key: "slave_2", name: "Living", last_room_error: null })],
    });
    const { hass, push } = makeSubHass(healthyPayload);
    const card = mountHealthCard({ show_header: true }, hass);

    await vi.waitFor(() => {
      expect(query(card, ".sh-unit-summary")).not.toBeNull();
    });
    await card.updateComplete;

    // Zero block <div> elements inside <button class="sh-unit-summary">.
    const summaryBtn = mustQuery<HTMLButtonElement>(card, ".sh-unit-summary");
    expect(queryAll(summaryBtn, "div")).toHaveLength(0);
    expect(query(summaryBtn, "span.sh-unit-left")).not.toBeNull();
    expect(query(summaryBtn, "span.sh-unit-text")).not.toBeNull();
    expect(query(summaryBtn, "span.sh-unit-name-line")).not.toBeNull();
    expect(query(summaryBtn, "span.sh-unit-right")).not.toBeNull();

    // Persistent live-region callout wrapper stays mounted with .is-empty when healthy.
    const gwCalloutLive = mustQuery(card, '.sh-col-gateway .sh-callout-live[role="status"]');
    expect(gwCalloutLive.classList.contains("is-empty")).toBe(true);
    expect(query(card, ".sh-callout")).toBeNull();

    summaryBtn.click();
    await card.updateComplete;
    const unitCalloutLive = mustQuery(card, '.sh-unit-details .sh-callout-live[role="status"]');
    expect(unitCalloutLive.classList.contains("is-empty")).toBe(true);

    push(
      makePayload({
        gateway: makeSystemHealthGateway({ last_job_error: "Modbus timeout" }),
        units: [makeUnit({ key: "slave_2", name: "Living", last_room_error: "CRC error" })],
      }),
    );
    await card.updateComplete;
    expect(gwCalloutLive.classList.contains("is-empty")).toBe(false);
    expect(mustQuery(gwCalloutLive, ".sh-callout").textContent).toContain("Modbus timeout");
    expect(unitCalloutLive.classList.contains("is-empty")).toBe(false);
    expect(mustQuery(unitCalloutLive, ".sh-callout").textContent).toContain("CRC error");
  });

  it("dismisses reset confirm bar on document-level Escape even when focus moved outside, ignoring while resetting", async () => {
    const pendingReset = createDeferred<void>();
    const callService = mockCallService(() => pendingReset.promise);
    const payload = makePayload({ cumulative: makeResetCumulative() });
    const { hass } = makeSubHass(payload, { callService });
    const card = mountHealthCard({ show_header: true, default_expand_diagnostics: true }, hass);

    await vi.waitFor(() => {
      expect(query(card, ".sh-reset-trigger")).not.toBeNull();
    });

    // Open confirm bar, move focus outside shadow DOM, press Escape on document -> dismisses cleanly.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    expect(query(card, ".mv-confirm-bar")).not.toBeNull();
    const outsideBtn = document.createElement("button");
    document.body.appendChild(outsideBtn);
    outsideBtn.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(query(card, ".mv-confirm-bar")).toBeNull();

    // While reset is in flight, document-level Escape must be ignored.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-confirm-submit").click();
    await card.updateComplete;
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(query(card, ".mv-confirm-bar")).not.toBeNull();

    pendingReset.resolve();
    await vi.waitFor(() => {
      expect(query(card, ".mv-confirm-bar")).toBeNull();
    });
  });

  it("exposes static metadata, sizing, display-only setConfig guard, and malformed YAML normalization", async () => {
    const stubConfig = MeltemSystemHealthCard.getStubConfig();
    expect(stubConfig).toEqual({
      type: "custom:meltem-system-health-card",
      show_header: true,
      show_support_links: true,
    });
    const form = MeltemSystemHealthCard.getConfigForm();
    expect(form.schema.map((f) => f.name)).toEqual([
      "show_header",
      "default_expand_diagnostics",
      "room_navigation_enabled",
      "show_support_links",
    ]);

    const callWS = mockCallWS(async (msg) =>
      makePayload({
        language: typeof msg.language === "string" ? msg.language : "en",
        cumulative: makeResetCumulative(),
      }),
    );

    const card = mountHealthCard(
      { ...stubConfig, default_expand_diagnostics: true },
      makeMockHass({ callWS }),
    );
    expect(card.getCardSize()).toBe(5);
    expect(card.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    await vi.waitFor(() => {
      expect(query(card, ".sh-reset-trigger")).not.toBeNull();
    });
    expect(callWS).toHaveBeenCalledTimes(1);

    // Open confirm bar, then perform display-only setConfig updates -> no extra WS call, bar preserved.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    expect(query(card, "#sh-reset-confirm-bar")).not.toBeNull();

    card.setConfig({
      show_header: false,
      default_expand_diagnostics: true,
      room_navigation_enabled: true,
      show_support_links: false,
    });
    await card.updateComplete;
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(query(card, ".mv-card-header")).toBeNull();
    expect(query(card, ".sh-support-footer")).toBeNull();
    expect(query(card, "#sh-reset-confirm-bar")).not.toBeNull();

    // Toggling show_support_links back on stays display-only and keeps confirm bar open.
    card.setConfig({
      show_header: false,
      default_expand_diagnostics: true,
      room_navigation_enabled: true,
      show_support_links: true,
    });
    await card.updateComplete;
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(query(card, ".sh-support-footer")).not.toBeNull();
    expect(query(card, "#sh-reset-confirm-bar")).not.toBeNull();

    // Changing default_expand_diagnostics from true -> false collapses disclosure and closes confirm bar.
    card.setConfig({
      show_header: true,
      default_expand_diagnostics: false,
    });
    await card.updateComplete;
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(query(card, ".mv-disclosure-body")).toBeNull();
    expect(query(card, "#sh-reset-confirm-bar")).toBeNull();

    // Malformed YAML values (arrays, stringified booleans, blank language) normalize safely.
    card.setConfig([] as unknown as SystemHealthCardConfig);
    await card.updateComplete;
    expect(query(card, ".mv-card-header")).not.toBeNull();
    expect(query(card, ".mv-disclosure-body")).toBeNull();

    card.setConfig({
      show_header: "false",
      default_expand_diagnostics: "false",
      room_navigation_enabled: "true",
      show_support_links: "false",
      language: "   ",
    } as unknown as SystemHealthCardConfig);
    await card.updateComplete;
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(query(card, ".mv-card-header")).not.toBeNull();
    expect(query(card, ".mv-disclosure-body")).toBeNull();
    expect(query(card, ".sh-support-footer")).not.toBeNull();
    mustQuery<HTMLButtonElement>(card, ".sh-unit-summary").click();
    await card.updateComplete;
    expect(query(card, '.sh-detail-actions a[href*="room-slave-2"]')).toBeNull();

    // Changing effective language triggers a WS refresh with the new language.
    card.setConfig({ language: "de" });
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledTimes(2);
      expect(callWS).toHaveBeenLastCalledWith({ type: WS_TYPE, language: "de" });
      expect(mustQuery(card, ".mv-card-title").textContent?.trim()).toBe("System- & Modbus-Status");
    });
  });

  it("gates 10s clock ticks on visible relative timestamps across collapsed, expanded, and empty units", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW_MS);

    const basePayload = makePayload({
      entry_id: "entry_a",
      gateway: makeSystemHealthGateway({ last_answer_iso: null }),
      units: [
        makeUnit({
          key: "slave_2",
          name: "Living Room",
          last_successful_update: null,
          read_groups: ["flow", "flow_control", "status", "temperature", "air_quality"].map(
            (group) =>
              makeReadGroup({
                group,
                last_successful_read: "2026-12-22T19:59:55Z",
                last_attempt: NOW_ISO,
              }),
          ),
        }),
        makeUnit({
          key: "slave_3",
          name: "Bath",
          last_successful_update: "2026-12-22T19:59:55Z",
          read_groups: [],
        }),
        makeUnit({
          key: "slave_4",
          name: "Attic",
          last_successful_update: null,
          read_groups: [],
        }),
      ],
    });
    const { hass } = makeSubHass(basePayload);
    const card = mountHealthCard({ show_header: true }, hass);

    await vi.waitFor(() => {
      expect(queryAll(card, ".sh-unit-summary")).toHaveLength(3);
    });

    // When gateway last_answer_iso is null and no unit is expanded, 10s ticks do not trigger updates.
    const updateSpy = vi.spyOn(card, "requestUpdate");
    updateSpy.mockClear();
    vi.advanceTimersByTime(20_000);
    await card.updateComplete;
    expect(updateSpy).not.toHaveBeenCalled();

    // Expanding Attic (last_successful_update=null, read_groups=[]) still has no visible timestamps.
    queryAll<HTMLButtonElement>(card, ".sh-unit-summary")[2].click();
    await card.updateComplete;
    updateSpy.mockClear();
    vi.advanceTimersByTime(10_000);
    await card.updateComplete;
    expect(updateSpy).not.toHaveBeenCalled();
    queryAll<HTMLButtonElement>(card, ".sh-unit-summary")[2].click();
    await card.updateComplete;

    // Expanding Living Room (all 5 healthy groups collapsed, last_successful_update=null) does not tick.
    queryAll<HTMLButtonElement>(card, ".sh-unit-summary")[0].click();
    await card.updateComplete;
    updateSpy.mockClear();
    vi.advanceTimersByTime(10_000);
    await card.updateComplete;
    expect(updateSpy).not.toHaveBeenCalled();

    // Expanding all 5 healthy groups reveals timestamps and updates on subsequent 10s ticks.
    mustQuery<HTMLButtonElement>(card, ".sh-groups-toggle").click();
    await card.updateComplete;
    expect(mustQuery(card, ".sh-group-age").textContent?.trim()).toBe("45 s ago");
    vi.advanceTimersByTime(10_000);
    await card.updateComplete;
    expect(mustQuery(card, ".sh-group-age").textContent?.trim()).toBe("55 s ago");

    // Collapsing Living Room and expanding Bath (last_successful_update set, 0 read groups) ticks cleanly.
    queryAll<HTMLButtonElement>(card, ".sh-unit-summary")[0].click();
    queryAll<HTMLButtonElement>(card, ".sh-unit-summary")[1].click();
    await card.updateComplete;
    expect(mustQuery(card, ".sh-unit-details").textContent).toContain("Updated 55 s ago");
    vi.advanceTimersByTime(10_000);
    await card.updateComplete;
    expect(mustQuery(card, ".sh-unit-details").textContent).toContain("Updated 1 min ago");
  });

  it("prunes expanded state on unit removal and resets transient state on entry switch, disconnect, and hass detach", async () => {
    const pendingReset = createDeferred<void>();
    const callService = mockCallService(() => pendingReset.promise);
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");

    const basePayload = makePayload({
      entry_id: "entry_a",
      units: [
        makeUnit({
          key: "slave_2",
          name: "Living Room",
          read_groups: ["flow", "flow_control", "status", "temperature", "air_quality"].map(
            (group) => makeReadGroup({ group }),
          ),
        }),
        makeUnit({
          key: "slave_3",
          name: "Bath",
          read_groups: [],
        }),
      ],
      cumulative: makeResetCumulative(),
    });
    const { hass, push } = makeSubHass(basePayload, { callService });
    const card = mountHealthCard({ show_header: true, default_expand_diagnostics: true }, hass);

    await vi.waitFor(() => {
      expect(queryAll(card, ".sh-unit-summary")).toHaveLength(2);
    });

    // Expand both units and Living Room's 5 healthy read groups, then remove Living Room -> prunes BOTH sets.
    const [livingSummary, bathSummary] = queryAll<HTMLButtonElement>(card, ".sh-unit-summary");
    livingSummary.click();
    bathSummary.click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-groups-toggle").click();
    await card.updateComplete;
    expect(queryAll(card, ".sh-group-row")).toHaveLength(5);

    push({ ...basePayload, units: [basePayload.units[1]] });
    await card.updateComplete;
    expect(queryAll(card, ".sh-unit-details")).toHaveLength(1);

    push(basePayload);
    await card.updateComplete;
    expect(queryAll(card, ".sh-unit-details")).toHaveLength(1);
    queryAll<HTMLButtonElement>(card, ".sh-unit-summary")[0].click();
    await card.updateComplete;
    expect(queryAll(card, ".sh-group-row")).toHaveLength(0);
    expect(mustQuery(card, ".sh-groups-toggle").textContent).toContain("Show all 5 groups");

    // Entry switch clears expanded units/read groups, closes confirm bar, and aborts in-flight reset.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-confirm-submit").click();
    await card.updateComplete;
    expect(mustQuery(card, ".sh-confirm-submit").getAttribute("aria-busy")).toBe("true");

    push({ ...basePayload, entry_id: "entry_b" });
    await card.updateComplete;
    expect(queryAll(card, ".sh-unit-details")).toHaveLength(0);
    expect(query(card, "#sh-reset-confirm-bar")).toBeNull();
    pendingReset.resolve();
    await settle(card);
    expect(toasts.events).toEqual([]);

    // Disconnect closes open confirm bar; reconnect does not restore it.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    expect(query(card, "#sh-reset-confirm-bar")).not.toBeNull();
    card.remove();
    document.body.appendChild(card);
    await card.updateComplete;
    expect(query(card, "#sh-reset-confirm-bar")).toBeNull();

    // Detaching hass clears confirm bar and resets hass getter.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    expect(query(card, "#sh-reset-confirm-bar")).not.toBeNull();
    card.hass = null;
    await card.updateComplete;
    expect(card.hass).toBeUndefined();
    expect(query(card, "#sh-reset-confirm-bar")).toBeNull();
  });

  it("handles aria-busy across disclosure collapse, modifier Escape keys, focus restoration, and non-stealing focus", async () => {
    const firstReset = createDeferred<void>();
    const secondReset = createDeferred<void>();
    const thirdReset = createDeferred<void>();
    let callCount = 0;
    const callService = mockCallService(() => {
      callCount += 1;
      if (callCount === 1) return firstReset.promise;
      if (callCount === 2) return secondReset.promise;
      return thirdReset.promise;
    });

    const payload = makePayload({ cumulative: makeResetCumulative() });
    const { hass, push } = makeSubHass(payload, { callService });
    const card = mountHealthCard({ show_header: true, default_expand_diagnostics: true }, hass);

    await vi.waitFor(() => {
      expect(query(card, ".sh-reset-trigger")).not.toBeNull();
    });

    // Confirm bar wires aria-describedby to prompt text and ignores modified/repeated Escape.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    const confirmBar = mustQuery(card, "#sh-reset-confirm-bar");
    expect(confirmBar.getAttribute("aria-describedby")).toBe("sh-reset-confirm-prompt");
    expect(mustQuery(card, "#sh-reset-confirm-prompt").textContent).toContain(
      "Reset all persisted",
    );
    confirmBar.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", ctrlKey: true, bubbles: true }),
    );
    confirmBar.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", repeat: true, bubbles: true }),
    );
    await card.updateComplete;
    expect(query(card, "#sh-reset-confirm-bar")).not.toBeNull();

    // Start reset, collapse & re-expand disclosure mid-flight -> trigger stays disabled with aria-busy.
    mustQuery<HTMLButtonElement>(card, ".sh-confirm-submit").click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".mv-disclosure-btn").click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".mv-disclosure-btn").click();
    await card.updateComplete;
    const busyTrigger = mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger");
    expect(busyTrigger.disabled).toBe(true);
    expect(busyTrigger.getAttribute("aria-busy")).toBe("true");

    // External focus must not be stolen when reset completes.
    const outsideBtn = document.createElement("button");
    document.body.appendChild(outsideBtn);
    outsideBtn.focus();
    firstReset.resolve();
    await vi.waitFor(() => {
      expect(busyTrigger.disabled).toBe(false);
    });
    await settle(card);
    expect(document.activeElement).toBe(outsideBtn);

    // Failed reset while focus is outside must also preserve external focus.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    const submitBtnOutside = mustQuery<HTMLButtonElement>(card, ".sh-confirm-submit");
    submitBtnOutside.click();
    await card.updateComplete;
    outsideBtn.focus();
    secondReset.reject(new Error("Temporary error"));
    await vi.waitFor(() => {
      expect(submitBtnOutside.disabled).toBe(false);
    });
    await settle(card);
    expect(document.activeElement).toBe(outsideBtn);

    // Removing reset_button_entity_id while focus is outside closes confirm bar without stealing focus.
    push({
      ...payload,
      cumulative: { ...payload.cumulative, reset_button_entity_id: null },
    });
    await settle(card);
    expect(query(card, "#sh-reset-confirm-bar")).toBeNull();
    expect(document.activeElement).toBe(outsideBtn);

    // Restore reset button: failed reset with focus inside confirm bar restores focus onto submit button.
    push(payload);
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    const submitBtn = mustQuery<HTMLButtonElement>(card, ".sh-confirm-submit");
    submitBtn.focus();
    submitBtn.click();
    await card.updateComplete;
    thirdReset.reject(new Error("Service unavailable"));
    await vi.waitFor(() => {
      expect(submitBtn.disabled).toBe(false);
    });
    await settle(card);
    expect(card.shadowRoot?.activeElement?.classList.contains("sh-confirm-submit")).toBe(true);

    // Removing reset_button_entity_id while focus is inside confirm bar restores focus to disclosure button.
    push({
      ...payload,
      cumulative: { ...payload.cumulative, reset_button_entity_id: null },
    });
    await settle(card);
    expect(query(card, "#sh-reset-confirm-bar")).toBeNull();
    expect(card.shadowRoot?.activeElement?.classList.contains("mv-disclosure-btn")).toBe(true);
  });

  it("sanitizes non-finite metrics, whitespace strings, unsafe URLs, and exposes landmark + WCAG 2.5.3 ARIA semantics", async () => {
    const edgePayload = makePayload({
      language: "de",
      integration_url: "javascript:alert(1)",
      repairs_url: "https://evil.example/repairs",
      gateway: makeSystemHealthGateway({
        connected: true,
        configured_unit_count: Number.NaN,
        available_unit_count: 2,
        reported_device_count: Number.NaN,
        mean_response_time_ms: Number.POSITIVE_INFINITY,
        request_success_rate: Number.NaN,
        last_answer_iso: "invalid-date",
        backoff_seconds: Number.POSITIVE_INFINITY,
        consecutive_timeouts: Number.POSITIVE_INFINITY,
        rf_load_current_hour: Number.NaN,
        rf_messages_current_hour: -1,
        uptime_days: Number.NEGATIVE_INFINITY,
        last_job_error: "   ",
        device_url: "//evil.example/device",
        entities: {
          gateway_connectivity: "   ",
          gateway_connected_devices: "   ",
          gateway_response_time: "   ",
          gateway_success_rate: "   ",
          gateway_last_answer: "   ",
        },
      }),
      units: [
        makeUnit({
          key: "slave_2",
          name: "Wohnzimmer",
          slave: Number.NaN,
          profile_label: "   ",
          device_url: "javascript:void(0)",
          navigation_path: "room-slave-2",
          available: false,
          connectivity: null,
          data_health_stale: true,
          last_successful_update: "invalid-date",
          last_room_error: "   ",
          rf_signal_strength: Number.NaN,
          rf_last_seen_age_seconds: -10,
          read_groups: [
            makeReadGroup({ group: "flow", last_error: "   " }),
            makeReadGroup({
              group: "status",
              stale: true,
              consecutive_failures: Number.POSITIVE_INFINITY,
              last_error: "Timeout",
            }),
          ],
          recent_writes: [makeWriteItem({ last_error: "   " })],
          entities: {
            connectivity: "   ",
            data_health: "   ",
            last_successful_update: "   ",
          },
        }),
        makeUnit({
          key: "slave_3",
          name: "Bad",
          slave: 3,
          profile_label: "M-WRG-S (-F)",
          device_url: "/config/devices/device/dev_3",
          navigation_path: "room-slave-3",
          available: false,
          connectivity: false,
          data_health_stale: null,
          error_status: true,
          last_successful_update: null,
          rf_signal_strength: -60,
          rf_last_seen_age_seconds: null,
          read_groups: [],
          recent_writes: [],
          entities: {
            connectivity: "binary_sensor.bath_conn",
            data_health: "binary_sensor.bath_health",
          },
        }),
        makeUnit({
          key: "slave_4",
          name: "Flur",
          slave: 4,
          profile_label: "M-WRG-S",
          device_url: null,
          navigation_path: "",
          available: true,
          connectivity: true,
          data_health_stale: false,
          last_successful_update: null,
          rf_signal_strength: null,
          rf_last_seen_age_seconds: 90,
          read_groups: [
            makeReadGroup({
              group: "flow",
              stale: true,
              consecutive_failures: 1234,
            }),
          ],
          recent_writes: [],
          entities: {},
        }),
      ],
      cumulative: makeSystemHealthCumulative({
        any_enabled: true,
        period_started_at: "not-a-date",
        modbus_attempts_total: Number.NaN,
        modbus_failures_total: -5,
        reset_button_entity_id: "   ",
      }),
    });

    const card = mountHealthCard(
      {
        show_header: true,
        default_expand_diagnostics: true,
        room_navigation_enabled: true,
        language: "de",
      },
      makeMockHass({ language: "de", callWS: async () => edgePayload }),
    );
    await vi.waitFor(() => {
      expect(queryAll(card, ".sh-unit-summary")).toHaveLength(3);
    });

    // Unsafe admin/gateway links are omitted; whitespace entity IDs render static tiles/chips.
    expect(query(card, ".sh-links-footer")).toBeNull();
    expect(queryAll(card, "button.mv-kpi-tile")).toHaveLength(0);
    expect(query(card, ".sh-col-gateway .sh-chip-row")).toBeNull();
    expect(query(card, ".sh-col-gateway .sh-callout")).toBeNull();
    expect(queryAll(card, ".sh-kpi-grid .mv-kpi-val").map((el) => el.textContent?.trim())).toEqual([
      "—",
      "—",
      "—",
      "—",
    ]);

    // Sections expose landmark headings and lists expose list/listitem semantics.
    expect(query(card, 'section[aria-labelledby="sh-gateway-heading"]')).not.toBeNull();
    expect(query(card, 'section[aria-labelledby="sh-units-heading"]')).not.toBeNull();
    expect(query(card, '.mv-bordered-list[role="list"]')).not.toBeNull();
    expect(queryAll(card, '.mv-bordered-row[role="listitem"]')).toHaveLength(3);

    // Unknown + stale unit displays [Veraltet] + [Wartet]; offline + fault displays [Störung] + [Offline].
    const summaries = queryAll<HTMLButtonElement>(card, ".sh-unit-summary");
    expect(
      queryAll(summaries[0], ".mv-chip.is-compact").map((el) => el.textContent?.trim()),
    ).toEqual(["Veraltet", "Wartet"]);
    expect(query(summaries[0], ".sh-unit-slave")).toBeNull();
    expect(query(summaries[0], ".sh-unit-sub")).toBeNull();
    expect(
      queryAll(summaries[1], ".mv-chip.is-compact").map((el) => el.textContent?.trim()),
    ).toEqual(["Störung", "Offline"]);
    expect(mustQuery(summaries[1], ".sh-unit-sub").textContent?.trim()).toBe("−60\u00a0dBm");
    expect(mustQuery(summaries[2], ".sh-unit-sub").textContent?.trim()).toBe("Funk 1\u00a0Min.");

    // Expand all 3 units to check sanitized details, DIN 5008 failure count, lists, and WCAG 2.5.3 labels.
    for (const s of summaries) s.click();
    await card.updateComplete;

    const details = queryAll(card, ".sh-unit-details");
    expect(details).toHaveLength(3);
    // Unit 1: blank errors omitted, unsafe device_url omitted, scoped German link label, list roles.
    expect(query(details[0], ".sh-callout")).toBeNull();
    expect(query(details[0], ".sh-chip-row")).toBeNull();
    expect(query(details[0], ".sh-write-err")).toBeNull();
    expect(query(details[0], '.sh-group-grid[role="list"]')).not.toBeNull();
    expect(query(details[0], '.sh-writes-list[role="list"]')).not.toBeNull();
    expect(mustQuery(details[0], ".sh-group-meta").textContent?.trim()).toBe("Timeout");
    const unit1Links = queryAll<HTMLAnchorElement>(details[0], "a");
    expect(unit1Links).toHaveLength(1);
    expect(unit1Links[0].getAttribute("aria-label")).toBe("Raum öffnen – Wohnzimmer");

    // Unit 2: offline connectivity chip (error), unknown data_health chip, scoped labels on chips & link.
    const unit2ChipLabels = queryAll<HTMLButtonElement>(details[1], ".sh-chip-row button").map(
      (b) => b.getAttribute("aria-label"),
    );
    expect(unit2ChipLabels).toContain("Getrennt – Bad");
    expect(unit2ChipLabels).toContain("Datenstatus – Bad");
    const unit2DeviceLink = queryAll<HTMLAnchorElement>(details[1], ".sh-detail-actions a")[1];
    expect(unit2DeviceLink.getAttribute("aria-label")).toBe("Geräteseite – Bad");

    // Unit 3: no telemetry chips, no detail actions, DIN 5008 grouped failure count ("1.234 Fehler").
    expect(query(details[2], ".sh-detail-actions")).toBeNull();
    expect(mustQuery(details[2], ".sh-group-meta").textContent?.trim()).toBe("1.234 Fehler");

    // Cumulative disclosure hides invalid period_started_at, non-finite counters, and blank reset entity.
    expect(query(card, ".sh-cum-grid")).toBeNull();
    expect(query(card, ".sh-reset-trigger")).toBeNull();
    expect(mustQuery(card, ".mv-disclosure-body").textContent).not.toContain("Zeitraum seit");
  });

  it("formats large German gateway metrics per DIN 5008 and omits unit-name aria suffixes for blank names", async () => {
    const manyGroups = ["flow", "flow_control", "status", "temperature", "air_quality"].map(
      (group) => makeReadGroup({ group }),
    );
    const card = mountHealthCard(
      { show_header: true, language: "de" },
      makeMockHass({
        language: "de",
        callWS: async () =>
          makePayload({
            language: "de",
            gateway: makeSystemHealthGateway({
              mean_response_time_ms: 1250,
              reported_device_count: 1000,
              backoff_seconds: 0.2,
              consecutive_timeouts: 1234,
            }),
            units: [
              makeUnit({
                name: "   ",
                navigation_path: "",
                device_url: null,
                read_groups: manyGroups,
              }),
            ],
          }),
      }),
    );

    await vi.waitFor(() => {
      expect(query(card, ".sh-kpi-grid")).not.toBeNull();
    });
    expect(mustQuery(card, ".sh-kpi-grid").textContent).toContain("1.250\u00a0ms");
    expect(mustQuery(card, ".sh-kpi-sub").textContent).toContain("1.000");
    const gwChipText = mustQuery(card, ".sh-col-gateway .sh-chip-row").textContent ?? "";
    expect(gwChipText).toContain("Wartezeit: 1\u00a0s");
    expect(gwChipText).toContain("Timeouts: 1.234");

    // Blank unit name omits aria-label suffix on both read-groups toggle and fallback Open details button.
    mustQuery<HTMLButtonElement>(card, ".sh-unit-summary").click();
    await card.updateComplete;
    expect(mustQuery<HTMLButtonElement>(card, ".sh-groups-toggle").hasAttribute("aria-label")).toBe(
      false,
    );
    expect(
      mustQuery<HTMLButtonElement>(card, ".sh-detail-actions button").hasAttribute("aria-label"),
    ).toBe(false);
  });

  it("renders localized EN/DE project support links and handles all admin × support footer combinations", async () => {
    const adminPayloadEn = makePayload({ language: "en" });
    const adminCard = mountHealthCard(
      { show_header: true },
      makeMockHass({ language: "en", callWS: async () => adminPayloadEn }),
    );
    await vi.waitFor(() => {
      expect(query(adminCard, ".sh-footer")).not.toBeNull();
    });

    // 1. Admin + support links (default): shared .sh-footer wraps both quick links and support row.
    expect(query(adminCard, ".sh-footer > .sh-links-footer")).not.toBeNull();
    const supportFooterEn = mustQuery(adminCard, ".sh-footer > .sh-support-footer");
    expect(mustQuery(supportFooterEn, ".sh-support-prefix").textContent?.trim()).toBe(
      "Meltem Modbus is free & open source · Support development:",
    );
    expect(mustQuery(supportFooterEn, ".sh-support-sep").getAttribute("aria-hidden")).toBe("true");
    const enLinks = queryAll<HTMLAnchorElement>(supportFooterEn, "a.mv-ext-link");
    expect(enLinks).toHaveLength(2);
    expect(enLinks.map((a) => a.getAttribute("href"))).toEqual([
      "https://github.com/sponsors/manndreas",
      "https://ko-fi.com/manndreas",
    ]);
    expect(enLinks.map((a) => a.textContent?.trim())).toEqual(["GitHub Sponsors", "Ko-fi"]);
    expect(enLinks.map((a) => a.getAttribute("aria-label"))).toEqual([
      "GitHub Sponsors (opens in a new tab)",
      "Ko-fi (opens in a new tab)",
    ]);
    for (const link of enLinks) {
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
      const icon = mustQuery(link, "ha-icon.mv-ext-link-icon");
      expect(icon.getAttribute("icon")).toBe("mdi:open-in-new");
      expect(icon.getAttribute("aria-hidden")).toBe("true");
    }

    // 2. Admin + show_support_links: false keeps .sh-footer & .sh-links-footer, omits support row.
    adminCard.setConfig({ show_header: true, show_support_links: false });
    await adminCard.updateComplete;
    expect(query(adminCard, ".sh-footer")).not.toBeNull();
    expect(query(adminCard, ".sh-links-footer")).not.toBeNull();
    expect(query(adminCard, ".sh-support-footer")).toBeNull();
    adminCard.remove();

    // 3. Non-admin + support links (German): renders .sh-footer & German support links without .sh-links-footer.
    const nonAdminPayloadDe = makePayload({
      language: "de",
      integration_url: null,
      repairs_url: null,
      gateway: makeSystemHealthGateway({ device_url: null }),
    });
    const nonAdminCard = mountHealthCard(
      { show_header: true, language: "de" },
      makeMockHass({ language: "de", callWS: async () => nonAdminPayloadDe }),
    );
    await vi.waitFor(() => {
      expect(query(nonAdminCard, ".sh-footer")).not.toBeNull();
    });
    expect(query(nonAdminCard, ".sh-links-footer")).toBeNull();
    const supportFooterDe = mustQuery(nonAdminCard, ".sh-footer > .sh-support-footer");
    expect(mustQuery(supportFooterDe, ".sh-support-prefix").textContent?.trim()).toBe(
      "Meltem Modbus ist kostenlos & Open Source · Entwicklung unterstützen:",
    );
    const deLinks = queryAll<HTMLAnchorElement>(supportFooterDe, "a.mv-ext-link");
    expect(deLinks).toHaveLength(2);
    expect(deLinks.map((a) => a.getAttribute("href"))).toEqual([
      "https://github.com/sponsors/manndreas",
      "https://ko-fi.com/manndreas",
    ]);
    expect(deLinks.map((a) => a.getAttribute("aria-label"))).toEqual([
      "GitHub Sponsors (öffnet in neuem Tab)",
      "Ko-fi (öffnet in neuem Tab)",
    ]);

    // 4. Non-admin + show_support_links: false omits .sh-footer completely (zero empty divider).
    nonAdminCard.setConfig({ show_header: true, language: "de", show_support_links: false });
    await nonAdminCard.updateComplete;
    expect(query(nonAdminCard, ".sh-footer")).toBeNull();
    expect(query(nonAdminCard, ".sh-links-footer")).toBeNull();
    expect(query(nonAdminCard, ".sh-support-footer")).toBeNull();
  });
});
