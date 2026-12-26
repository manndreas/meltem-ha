import { describe, expect, it, vi } from "vitest";

import { MeltemSystemHealthCard } from "../src/cards/system_health/system-health-card.ts";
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
import type { SystemHealthPayload, WriteStatusKind } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  makeSystemHealthPayload as makePayload,
  makeSystemHealthCumulative,
  makeSystemHealthGateway,
  makeSystemHealthUnit as makeUnit,
  TEST_NOW_ISO as NOW_ISO,
  TEST_NOW_MS as NOW_MS,
} from "./helpers/fixtures.ts";
import { captureEvents, makeMockHass, makeSubHass, mockCallWS, mountCard } from "./helpers/hass.ts";

defineElementOnce("mv-test-system-health-card", MeltemSystemHealthCard);

describe("system-health-logic pure helpers", () => {
  it("classifies overall health, success rates, unit health, and read-group partitions", () => {
    const healthy = makePayload({ units: [makeUnit()] });
    expect(overallSystemHealth(healthy)).toBe("healthy");
    expect(overallSystemHealth(makePayload({ gateway: null }))).toBe("waiting");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit()],
          gateway: { ...healthy.gateway!, connected: null },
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
          gateway: { ...healthy.gateway!, connected: false },
        }),
      ),
    ).toBe("offline");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit({ error_status: true })],
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit()],
          gateway: { ...healthy.gateway!, request_success_rate: 97.5 },
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit()],
          gateway: { ...healthy.gateway!, backoff_seconds: 0 },
        }),
      ),
    ).toBe("healthy");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit()],
          gateway: { ...healthy.gateway!, consecutive_timeouts: 1 },
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit()],
          gateway: { ...healthy.gateway!, reported_device_count: 3 },
        }),
      ),
    ).toBe("attention");

    expect(successRateTone(null)).toBe("muted");
    expect(successRateTone(99)).toBe("ok");
    expect(successRateTone(94)).toBe("warn");
    expect(successRateTone(80)).toBe("error");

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

    const rgFresh = {
      group: "flow",
      stale: false,
      consecutive_failures: 0,
      last_successful_read: NOW_ISO,
      last_attempt: NOW_ISO,
      last_error: null,
    };
    const rgRetrying = {
      group: "temperature",
      stale: false,
      consecutive_failures: 2,
      last_successful_read: NOW_ISO,
      last_attempt: NOW_ISO,
      last_error: "Modbus timeout",
    };
    const rgCoreRetryNull = {
      group: "status",
      stale: null,
      consecutive_failures: 1,
      last_successful_read: null,
      last_attempt: NOW_ISO,
      last_error: "Timeout",
    };
    const rgUnsupportedOpt = {
      group: "rf_signal",
      stale: null,
      consecutive_failures: 1,
      last_successful_read: null,
      last_attempt: NOW_ISO,
      last_error: "Illegal data address",
    };
    const rgWaiting = {
      group: "hours",
      stale: null,
      consecutive_failures: 0,
      last_successful_read: null,
      last_attempt: null,
      last_error: null,
    };
    const rgStale = {
      group: "filter",
      stale: true,
      consecutive_failures: 3,
      last_successful_read: NOW_ISO,
      last_attempt: NOW_ISO,
      last_error: "Timeout",
    };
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

  it("formats transport types, read groups, write keys, badges, and relative timestamps in EN & DE", () => {
    expect(transportLabelKey("serial")).toBe("transport_serial");
    expect(transportLabelKey("rtu_over_tcp")).toBe("transport_rtu_over_tcp");
    expect(transportLabelKey("modbus_tcp")).toBe("transport_modbus_tcp");

    expect(readGroupLabel("flow", "en")).toBe("Airflow");
    expect(readGroupLabel("flow_control", "de")).toBe("Modus & Sollwerte");
    expect(readGroupLabel("custom_group", "en")).toBe("custom_group");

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
    expect(formatWriteKeyLabel("control_setting:unknown_key", "en")).toContain("unknown_key");
    expect(formatWriteKeyLabel("external_input:external_input_level", "de")).toContain(
      "Schaltstufe",
    );
    expect(formatWriteKeyLabel("external_input:custom", "de")).toContain("custom");
    expect(formatWriteKeyLabel("other_key", "en")).toBe("other_key");

    expect(systemHealthCardTone("offline")).toBe("red");
    expect(systemHealthCardTone("attention")).toBe("amber");
    expect(systemHealthCardTone("waiting")).toBe("blue");
    expect(systemHealthCardTone("healthy")).toBe("green");

    expect(writeStatusBadge("confirmed", "en").tone).toBe("ok");
    expect(writeStatusBadge("pending", "en").tone).toBe("info");
    expect(writeStatusBadge("unverifiable", "en").tone).toBe("muted");
    expect(writeStatusBadge("superseded", "de")).toEqual({ label: "Ersetzt", tone: "muted" });
    expect(writeStatusBadge("mismatch", "en").tone).toBe("warn");
    expect(writeStatusBadge("unconfirmed", "en").tone).toBe("warn");
    expect(writeStatusBadge("failed", "en").tone).toBe("error");

    expect(formatRelativeAge(null, NOW_MS, "en")).toBe("—");
    expect(formatRelativeAge("not-a-date", NOW_MS, "en")).toBe("—");
    expect(formatRelativeAge("2026-12-22T19:59:58Z", NOW_MS, "en")).toBe("just now");
    expect(formatRelativeAge("2026-12-22T19:59:30Z", NOW_MS, "en")).toBe("30 s ago");
    expect(formatRelativeAge("2026-12-22T19:55:00Z", NOW_MS, "de")).toBe("vor 5\u00a0Min.");
    expect(formatRelativeAge("2026-12-22T17:00:00Z", NOW_MS, "en")).toBe("3 h ago");
    expect(formatRelativeAge("2026-12-20T20:00:00Z", NOW_MS, "de")).toBe("vor 2\u00a0T.");

    expect(formatAgeSeconds(null, "en")).toBe("—");
    expect(formatAgeSeconds(-5, "en")).toBe("—");
    expect(formatAgeSeconds(15, "en")).toBe("15 s");
    expect(formatAgeSeconds(180, "en")).toBe("3 min");
    expect(formatAgeSeconds(180, "de")).toBe("3\u00a0Min.");
    expect(formatAgeSeconds(7200, "en")).toBe("2 h");
    expect(formatAgeSeconds(7200, "de")).toBe("2\u00a0Std.");
    expect(formatAgeSeconds(172_800, "en")).toBe("2 d");
    expect(formatAgeSeconds(172_800, "de")).toBe("2\u00a0T.");

    expect(formatShortDate(null, "en")).toBe("—");
    expect(formatShortDate("invalid", "en")).toBe("—");
    expect(formatShortDate(NOW_ISO, "de")).toContain("2026");
  });

  it("handles non-finite numbers, clock skew, extreme timestamps, prototype keys, and waiting-unit faults", () => {
    const healthy = makePayload({ units: [makeUnit()] });

    // Waiting units with active hardware faults or stale data escalate to attention.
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
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit({ connectivity: false })],
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit({ data_health_stale: true })],
        }),
      ),
    ).toBe("attention");

    // Non-finite gateway metrics & blank job errors do not falsely trigger attention.
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit()],
          gateway: {
            ...healthy.gateway!,
            request_success_rate: Number.NaN,
            reported_device_count: Number.NaN,
            backoff_seconds: Number.POSITIVE_INFINITY,
            consecutive_timeouts: Number.NaN,
            last_job_error: "   ",
          },
        }),
      ),
    ).toBe("healthy");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit()],
          gateway: {
            ...healthy.gateway!,
            request_success_rate: Number.NEGATIVE_INFINITY,
            configured_unit_count: Number.NaN,
            backoff_seconds: -0,
            consecutive_timeouts: -2,
            last_job_error: "",
          },
        }),
      ),
    ).toBe("healthy");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit()],
          gateway: { ...healthy.gateway!, request_success_rate: 80 },
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit()],
          gateway: { ...healthy.gateway!, backoff_seconds: 0.5 },
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit()],
          gateway: { ...healthy.gateway!, last_job_error: "Timeout on slave 2" },
        }),
      ),
    ).toBe("attention");

    // Exact successRateTone boundaries and non-finite guards.
    expect(successRateTone(undefined)).toBe("muted");
    expect(successRateTone(Number.NaN)).toBe("muted");
    expect(successRateTone(Number.POSITIVE_INFINITY)).toBe("muted");
    expect(successRateTone(Number.NEGATIVE_INFINITY)).toBe("muted");
    expect(successRateTone(98)).toBe("ok");
    expect(successRateTone(97.9)).toBe("warn");
    expect(successRateTone(90)).toBe("warn");
    expect(successRateTone(89.9)).toBe("error");
    expect(successRateTone(0)).toBe("error");
    expect(successRateTone(-0)).toBe("error");

    // Read-group blank error, non-finite failure count, and optional diagnostic edge cases.
    expect(
      classifyReadGroup({
        group: "flow",
        stale: false,
        consecutive_failures: 0,
        last_successful_read: NOW_ISO,
        last_attempt: NOW_ISO,
        last_error: "   ",
      }).state,
    ).toBe("fresh");
    expect(
      classifyReadGroup({
        group: "flow",
        stale: false,
        consecutive_failures: Number.NaN,
        last_successful_read: NOW_ISO,
        last_attempt: NOW_ISO,
        last_error: null,
      }).state,
    ).toBe("fresh");
    expect(
      classifyReadGroup({
        group: "flow",
        stale: false,
        consecutive_failures: 0,
        last_successful_read: NOW_ISO,
        last_attempt: NOW_ISO,
        last_error: "CRC error",
      }).state,
    ).toBe("retrying");
    expect(
      classifyReadGroup({
        group: "rf_signal",
        stale: null,
        consecutive_failures: 1,
        last_successful_read: null,
        last_attempt: NOW_ISO,
        last_error: null,
      }).state,
    ).toBe("unsupported");
    expect(
      classifyReadGroup({
        group: "rf_signal",
        stale: null,
        consecutive_failures: 1,
        last_successful_read: NOW_ISO,
        last_attempt: NOW_ISO,
        last_error: "Timeout",
      }).state,
    ).toBe("retrying");
    expect(
      classifyReadGroup({
        group: "rf_signal",
        stale: null,
        consecutive_failures: 1,
        last_successful_read: null,
        last_attempt: null,
        last_error: "Timeout",
      }).state,
    ).toBe("retrying");

    // Prototype-safe lookups and blank prefixed write keys.
    expect(readGroupLabel("toString", "en")).toBe("toString");
    expect(readGroupLabel("constructor", "de")).toBe("constructor");
    expect(formatWriteKeyLabel("toString", "en")).toBe("toString");
    expect(formatWriteKeyLabel("control_setting:", "en")).toBe("control_setting:");
    expect(formatWriteKeyLabel("control_setting:   ", "de")).toBe("control_setting:   ");
    expect(formatWriteKeyLabel("external_input:", "en")).toBe("external_input:");
    expect(formatWriteKeyLabel("external_input:   ", "de")).toBe("external_input:   ");
    expect(formatWriteKeyLabel("control_setting:toString", "en")).toBe("Setting (toString)");
    expect(formatWriteKeyLabel("external_input:constructor", "en")).toBe(
      "External input (constructor)",
    );

    // Unknown runtime write status falls back safely to muted badge.
    expect(writeStatusBadge("future_status" as WriteStatusKind, "en")).toEqual({
      label: "future_status",
      tone: "muted",
    });

    // Relative age: invalid/extreme clocks, future skew, epoch 0, exact boundaries, DIN 5008 grouping.
    expect(formatRelativeAge(undefined, NOW_MS, "en")).toBe("—");
    expect(formatRelativeAge("   ", NOW_MS, "en")).toBe("—");
    expect(formatRelativeAge("+275760-09-13T00:00:00.001Z", NOW_MS, "en")).toBe("—");
    expect(formatRelativeAge(NOW_ISO, Number.NaN, "en")).toBe("—");
    expect(formatRelativeAge(NOW_ISO, Number.POSITIVE_INFINITY, "en")).toBe("—");
    expect(formatRelativeAge(NOW_ISO, Number.NEGATIVE_INFINITY, "en")).toBe("—");
    expect(formatRelativeAge(NOW_ISO, 8_640_000_000_000_001, "en")).toBe("—");
    expect(formatRelativeAge(NOW_ISO, -8_640_000_000_000_001, "en")).toBe("—");
    expect(formatRelativeAge("1970-01-01T00:00:00Z", 0, "en")).toBe("just now");
    expect(formatRelativeAge("2026-12-22T20:05:00Z", NOW_MS, "en")).toBe("just now");
    expect(formatRelativeAge("2026-12-22T20:05:00Z", NOW_MS, "de")).toBe("gerade eben");
    expect(formatRelativeAge(NOW_ISO, NOW_MS + 4_499, "en")).toBe("just now");
    expect(formatRelativeAge(NOW_ISO, NOW_MS + 4_500, "en")).toBe("5 s ago");
    expect(formatRelativeAge(NOW_ISO, NOW_MS + 4_500, "de")).toBe("vor 5\u00a0s");
    expect(formatRelativeAge(NOW_ISO, NOW_MS + 59_500, "en")).toBe("1 min ago");
    expect(formatRelativeAge(NOW_ISO, NOW_MS + 3_599_500, "de")).toBe("vor 1\u00a0Std.");
    expect(formatRelativeAge(NOW_ISO, NOW_MS + 86_399_500, "en")).toBe("1 d ago");
    expect(formatRelativeAge(NOW_ISO, NOW_MS + 1_234 * 86_400_000, "en")).toBe("1,234 d ago");
    expect(formatRelativeAge(NOW_ISO, NOW_MS + 1_234 * 86_400_000, "de")).toBe("vor 1.234\u00a0T.");

    // Duration seconds: non-finite, negative, -0, boundaries, DIN 5008 large day counts.
    expect(formatAgeSeconds(undefined, "en")).toBe("—");
    expect(formatAgeSeconds(Number.NaN, "en")).toBe("—");
    expect(formatAgeSeconds(Number.POSITIVE_INFINITY, "en")).toBe("—");
    expect(formatAgeSeconds(Number.NEGATIVE_INFINITY, "en")).toBe("—");
    expect(formatAgeSeconds(-0.1, "en")).toBe("—");
    expect(formatAgeSeconds(0, "en")).toBe("0 s");
    expect(formatAgeSeconds(-0, "de")).toBe("0\u00a0s");
    expect(formatAgeSeconds(59.4, "en")).toBe("59 s");
    expect(formatAgeSeconds(59.5, "en")).toBe("1 min");
    expect(formatAgeSeconds(3599.5, "de")).toBe("1\u00a0Std.");
    expect(formatAgeSeconds(86_399.5, "en")).toBe("1 d");
    expect(formatAgeSeconds(1_234 * 86_400, "en")).toBe("1,234 d");
    expect(formatAgeSeconds(1_234 * 86_400, "de")).toBe("1.234\u00a0T.");

    // Short date: undefined, blank, extreme, epoch 0.
    expect(formatShortDate(undefined, "en")).toBe("—");
    expect(formatShortDate("   ", "en")).toBe("—");
    expect(formatShortDate("+275760-09-13T00:00:00.001Z", "en")).toBe("—");
    expect(formatShortDate("1970-01-01T00:00:00Z", "en")).toContain("1970");
  });
});

describe("MeltemSystemHealthCard DOM & interactions", () => {
  it("renders skeleton, error + retry, and calm empty states", async () => {
    let resolvePending!: (p: SystemHealthPayload) => void;
    const pendingCall = mockCallWS(
      () =>
        new Promise<SystemHealthPayload>((res) => {
          resolvePending = res;
        }),
    );

    const card = mountCard<MeltemSystemHealthCard>("mv-test-system-health-card", {
      show_header: true,
      room_navigation_enabled: true,
    });

    card.hass = makeMockHass({ callWS: pendingCall });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("is-chrome-state")).toBe(
      true,
    );
    const skeleton = card.shadowRoot?.querySelector(".mv-skeleton");
    expect(skeleton?.getAttribute("aria-busy")).toBe("true");
    expect(skeleton?.getAttribute("aria-label")).toBe("Loading…");

    resolvePending(makePayload({ found: false, gateway: null, units: [] }));
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("is-chrome-state")).toBe(
        true,
      );
      expect(card.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
    card.remove();

    // Error state -> Retry recovers cleanly.
    let fail = true;
    const retryCard = mountCard<MeltemSystemHealthCard>(
      "mv-test-system-health-card",
      { show_header: false },
      makeMockHass({
        callWS: async () => {
          if (fail) throw new Error("Gateway WS down");
          return makePayload();
        },
      }),
    );
    await vi.waitFor(() => {
      expect(
        retryCard.shadowRoot?.querySelector("ha-card")?.classList.contains("is-chrome-state"),
      ).toBe(true);
      expect(retryCard.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Gateway WS down",
      );
    });
    fail = false;
    retryCard.shadowRoot?.querySelector<HTMLButtonElement>(".mv-error-box .mv-retry-btn")?.click();
    await vi.waitFor(() => {
      expect(retryCard.shadowRoot?.querySelector(".sh-kpi-grid")).not.toBeNull();
      expect(retryCard.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
      expect(retryCard.shadowRoot?.querySelector("ha-card")?.classList.contains("tone-amber")).toBe(
        true,
      );
    });
    expect(retryCard.hass).toBeDefined();
  });

  it("renders gateway diagnostics, opt-in chips, expandable unit health, cumulative disclosure, and admin links", async () => {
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

    const card = mountCard<MeltemSystemHealthCard>("mv-test-system-health-card", {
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
      expect(card.shadowRoot?.querySelector(".mv-card-title")?.textContent?.trim()).toBe(
        "System- & Modbus-Status",
      );
    });

    // Optional chips & callout render cleanly.
    const chips = Array.from(card.shadowRoot?.querySelectorAll(".sh-chip-row .mv-chip") ?? []);
    expect(chips.length).toBe(5);
    (chips[0] as HTMLButtonElement).click();
    (chips[1] as HTMLButtonElement).click();
    (chips[2] as HTMLButtonElement).click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.gw_rf_load",
      "sensor.gw_rf_msgs",
      "sensor.gw_uptime",
    ]);
    expect(card.shadowRoot?.querySelector(".mv-alert-row.sh-callout")?.textContent).toContain(
      "Timeout on slave 3",
    );

    // Clicking gateway connectivity pill and KPI opens more-info.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-gateway-head-badges button")?.click();
    card.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-kpi-tile")?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toContain("binary_sensor.gw_conn");
    expect(moreInfo.events.map((e) => e.entityId)).toContain("sensor.gw_devices");

    // Expand both units to verify read groups, writes, writes_none, and detail actions.
    const unitSummaries = card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".sh-unit-summary");
    expect(unitSummaries?.length).toBe(2);
    expect(unitSummaries?.[0]?.hasAttribute("aria-label")).toBe(false);
    expect(unitSummaries?.[1]?.hasAttribute("aria-label")).toBe(false);
    unitSummaries?.[0]?.click();
    unitSummaries?.[1]?.click();
    await card.updateComplete;

    expect(card.shadowRoot?.querySelectorAll(".sh-unit-details").length).toBe(2);
    expect(unitSummaries?.[0]?.getAttribute("aria-controls")).toBe("sh-unit-panel-slave_2");
    expect(card.shadowRoot?.querySelector("#sh-unit-panel-slave_2")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".sh-unit-details .sh-hint")?.textContent).toContain(
      "Keine aktuellen Befehlsrückmeldungen",
    );
    expect(card.shadowRoot?.querySelectorAll(".sh-write-row").length).toBe(2);
    expect(card.shadowRoot?.querySelector(".sh-write-err")?.textContent).toContain("Write refused");

    // Click Open room & Device page links + admin footer quick links.
    const detailLinks =
      card.shadowRoot?.querySelectorAll<HTMLAnchorElement>(".sh-detail-actions a");
    expect(detailLinks?.length).toBeGreaterThanOrEqual(2);
    detailLinks?.[0]?.click();
    detailLinks?.[1]?.click();
    // Cmd-click does not hijack default navigation.
    const metaClick = new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true });
    card.shadowRoot
      ?.querySelector<HTMLAnchorElement>(".sh-links-footer a")
      ?.dispatchEvent(metaClick);
    expect(metaClick.defaultPrevented).toBe(false);
    const footerLinks = card.shadowRoot?.querySelectorAll<HTMLAnchorElement>(".sh-links-footer a");
    expect(footerLinks?.length).toBe(3);
    footerLinks?.[0]?.click();
    footerLinks?.[1]?.click();
    footerLinks?.[2]?.click();
    expect(nav.events.length).toBeGreaterThanOrEqual(5);

    unitSummaries?.[0]?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".sh-unit-details").length).toBe(1);

    // Expand cumulative disclosure when disabled -> calm opt-in hint + gateway link.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-disclosure-btn")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-disclosure-body .sh-hint")?.textContent).toContain(
      "standardmäßig deaktiviert",
    );
    card.shadowRoot?.querySelector<HTMLAnchorElement>(".mv-disclosure-body a")?.click();

    moreInfo.stop();
    nav.stop();
  });

  it("displays enabled cumulative counters and confirms counter reset via button.press", async () => {
    let shouldFail = false;
    const callService = vi.fn(async () => {
      if (shouldFail) throw new Error("Reset failed");
    });

    const payload = makePayload({
      cumulative: makeSystemHealthCumulative({
        any_enabled: true,
        period_started_at: "2026-12-20T10:00:00Z",
        modbus_attempts_total: 4520,
        modbus_failures_total: 3,
        link_recycles_total: 0,
        failed_read_groups_total: 1,
        write_issues_total: 0,
        reset_button_entity_id: "button.gw_reset",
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

    const card = mountCard<MeltemSystemHealthCard>(
      "mv-test-system-health-card",
      { show_header: true, default_expand_diagnostics: true },
      makeMockHass({ callWS: async () => payload, callService }),
    );

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll(".sh-cum-grid .mv-kpi-tile").length).toBe(5);
    });
    expect(card.shadowRoot?.querySelector(".sh-cum-grid .mv-kpi-val")?.textContent?.trim()).toBe(
      "4,520",
    );

    const resetBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger");
    expect(resetBtn).not.toBeNull();
    resetBtn?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();

    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-confirm-cancel")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(callService).not.toHaveBeenCalled();

    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger")?.click();
    await card.updateComplete;
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-confirm-submit")?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "button",
        "press",
        {},
        { entity_id: "button.gw_reset" },
      );
      expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    });

    shouldFail = true;
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger")?.click();
    await card.updateComplete;
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-confirm-submit")?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(2);
    });
  });

  it("handles offline gateway, 0 units, hidden admin links, and collapsible healthy read groups", async () => {
    const manyGroups = ["flow", "flow_control", "status", "temperature", "air_quality"].map(
      (group) => ({
        group,
        stale: false,
        consecutive_failures: 0,
        last_successful_read: NOW_ISO,
        last_attempt: NOW_ISO,
        last_error: null,
      }),
    );

    const card = mountCard<MeltemSystemHealthCard>(
      "mv-test-system-health-card",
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
      expect(card.shadowRoot?.querySelector(".sh-unit-summary")).not.toBeNull();
    });
    expect(card.shadowRoot?.querySelector(".sh-links-footer")).toBeNull();
    expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("tone-green")).toBe(true);

    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-unit-summary")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".sh-group-row").length).toBe(0);
    const toggleBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-groups-toggle");
    expect(toggleBtn?.textContent).toContain("Show all 5 groups");
    toggleBtn?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".sh-group-row").length).toBe(5);
    expect(toggleBtn?.textContent).toContain("Hide healthy groups");
    toggleBtn?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".sh-group-row").length).toBe(0);
    card.remove();

    // 0 units keeps gateway telemetry visible and renders calm empty state in units column.
    const zeroUnitsCard = mountCard<MeltemSystemHealthCard>(
      "mv-test-system-health-card",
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
      expect(zeroUnitsCard.shadowRoot?.querySelector(".sh-kpi-grid")).not.toBeNull();
    });
    expect(
      zeroUnitsCard.shadowRoot?.querySelector(".mv-card-header .mv-chip.is-error")?.textContent,
    ).toContain("Gateway offline");
    expect(zeroUnitsCard.shadowRoot?.querySelector("ha-card")?.classList.contains("tone-red")).toBe(
      true,
    );
    expect(zeroUnitsCard.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
  });

  it("handles fault drill-downs, retrying/unsupported groups, standalone more-info fallback, and reset guards", async () => {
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
          available: true,
          connectivity: true,
          data_health_stale: false,
          error_status: true,
          device_fault: true,
          value_error_status: true,
          rf_comm_status: true,
          rf_signal_strength: -52,
          rf_last_seen_age_seconds: 40,
          read_groups: [
            {
              group: "flow",
              stale: false,
              consecutive_failures: 2,
              last_successful_read: NOW_ISO,
              last_attempt: NOW_ISO,
              last_error: "Transient timeout",
            },
            {
              group: "rf_signal",
              stale: null,
              consecutive_failures: 1,
              last_successful_read: null,
              last_attempt: NOW_ISO,
              last_error: "Illegal data address",
            },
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
      ],
    });

    const card = mountCard<MeltemSystemHealthCard>("mv-test-system-health-card");
    card.setConfig(undefined as unknown as Record<string, unknown>);

    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    card.hass = makeMockHass({ callWS: async () => payload });

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".sh-kpi-grid")).not.toBeNull();
    });

    const gwChips = Array.from(
      card.shadowRoot?.querySelectorAll(".sh-col-gateway .sh-chip-row .mv-chip") ?? [],
    );
    expect(gwChips.length).toBe(3);
    expect(gwChips.every((el) => el.tagName === "SPAN")).toBe(true);

    const unitsKpi = card.shadowRoot?.querySelector(".sh-kpi-grid .mv-kpi-tile");
    expect(unitsKpi?.classList.contains("is-warn")).toBe(true);
    expect(unitsKpi?.querySelector(".sh-kpi-dot.warn")).not.toBeNull();

    const unitSummary = card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-unit-summary");
    const unitBadges = Array.from(unitSummary?.querySelectorAll(".mv-chip.is-compact") ?? []).map(
      (b) => b.textContent?.trim(),
    );
    expect(unitBadges).toEqual(["Fault"]);

    unitSummary?.click();
    await card.updateComplete;
    const unitChipBtns = Array.from(
      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(
        ".sh-unit-details .sh-chip-row button",
      ) ?? [],
    );
    expect(unitChipBtns.length).toBe(9);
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

    const groupRows = Array.from(card.shadowRoot?.querySelectorAll(".sh-group-row") ?? []);
    expect(groupRows.length).toBe(2);
    expect(groupRows[0]?.classList.contains("is-warn")).toBe(true);
    expect(groupRows[0]?.textContent).toContain("Retrying");
    expect(groupRows[1]?.classList.contains("is-warn")).toBe(false);
    expect(groupRows[1]?.textContent).toContain("Unsupported");

    const openDetailsBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(
      ".sh-detail-actions button.mv-btn-secondary",
    );
    expect(openDetailsBtn?.textContent).toContain("Open details");
    openDetailsBtn?.click();
    expect(moreInfo.events.at(-1)?.entityId).toBe("binary_sensor.living_conn");
    moreInfo.stop();
  });

  it("supports Escape/focus on reset confirm, double-click guard, _watchKey + post-load error, and 10s timer + visibilitychange", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW_MS);

    let wsCalls = 0;
    let shouldFailWs = false;
    let resolveReset!: () => void;
    const callService = vi.fn(
      () =>
        new Promise<void>((res) => {
          resolveReset = res;
        }),
    );
    const callWS = mockCallWS(async () => {
      wsCalls += 1;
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
        cumulative: makeSystemHealthCumulative({
          any_enabled: true,
          reset_button_entity_id: "button.gw_reset",
          entities: { gateway_reset_diagnostics: "button.gw_reset" },
        }),
      });
    });

    const card = mountCard<MeltemSystemHealthCard>(
      "mv-test-system-health-card",
      { show_header: true, default_expand_diagnostics: true },
      makeMockHass({
        states: { "binary_sensor.living_error": { state: "off" } },
        callWS,
        callService,
      }),
    );

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".sh-reset-trigger")).not.toBeNull();
    });
    expect(wsCalls).toBe(1);
    expect(card.shadowRoot?.querySelector(".mv-disclosure-body .sh-hint")?.textContent).toContain(
      "No cumulative counter sensors",
    );

    // Escape dismisses & restores focus.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger")?.click();
    await card.updateComplete;
    const confirmBar = card.shadowRoot?.querySelector<HTMLElement>(".mv-confirm-bar");
    expect(confirmBar?.getAttribute("role")).toBe("region");
    confirmBar?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(card.shadowRoot?.activeElement?.classList.contains("sh-reset-trigger")).toBe(true);

    // Pending reset disables buttons, ignores double-click & Escape until settled, then triggers fallback refresh.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger")?.click();
    await card.updateComplete;
    const submitBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-confirm-submit");
    submitBtn?.click();
    await card.updateComplete;
    expect(submitBtn?.disabled).toBe(true);
    submitBtn?.click();
    expect(callService).toHaveBeenCalledTimes(1);
    card.shadowRoot
      ?.querySelector<HTMLElement>(".mv-confirm-bar")
      ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();

    resolveReset();
    await vi.waitFor(() => {
      expect(wsCalls).toBe(2);
      expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    });

    // Watched entity change triggers fallback refresh; post-load error banner recovers on Retry.
    shouldFailWs = true;
    card.hass = {
      ...card.hass,
      states: { "binary_sensor.living_error": { state: "on" } },
    };
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".sh-post-error .mv-error-box")?.textContent).toContain(
        "Refresh timeout",
      );
    });
    shouldFailWs = false;
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-post-error .mv-retry-btn")?.click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".sh-post-error")).toBeNull();
    });

    // 10s interval ticks & visibilitychange refresh relative timestamps.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-unit-summary")?.click();
    await card.updateComplete;
    vi.advanceTimersByTime(10_000);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".sh-unit-details")?.textContent).toContain("15 s ago");

    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    vi.advanceTimersByTime(50_000);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".sh-unit-details")?.textContent).toContain("15 s ago");

    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".sh-unit-details")?.textContent).toContain("1 min ago");

    // Closing cumulative disclosure clears open confirm bar and honors user toggle.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger")?.click();
    await card.updateComplete;
    card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-disclosure-btn")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-disclosure-body")).toBeNull();

    card.remove();
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
  });

  it("handles subscribeMessage push updates and waiting status pill", async () => {
    const { hass, push, unsubscribe } = makeSubHass(
      makePayload({
        gateway: makeSystemHealthGateway({ connected: null }),
        units: [makeUnit()],
      }),
    );

    const card = mountCard<MeltemSystemHealthCard>(
      "mv-test-system-health-card",
      { show_header: true },
      hass,
    );

    await vi.waitFor(() => {
      expect(
        card.shadowRoot?.querySelector(".mv-card-header .mv-chip.is-info")?.textContent,
      ).toContain("Waiting for data");
    });
    expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("tone-blue")).toBe(true);

    push(
      makePayload({
        gateway: makeSystemHealthGateway({ connected: false }),
        units: [makeUnit({ connectivity: false, available: false })],
      }),
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("tone-red")).toBe(true);
    });

    card.remove();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("hides disabled cumulative disclosure for non-admins, keeps read-only counters, preserves setConfig toggle, handles >4 mixed groups & dual badges, and guards reset lifecycle", async () => {
    // Non-admin (device_url: null) with any_enabled=false hides cumulative disclosure completely.
    const nonAdminHidden = mountCard<MeltemSystemHealthCard>(
      "mv-test-system-health-card",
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
      expect(nonAdminHidden.shadowRoot?.querySelector(".sh-kpi-grid")).not.toBeNull();
    });
    expect(nonAdminHidden.shadowRoot?.querySelector(".mv-disclosure")).toBeNull();
    nonAdminHidden.remove();

    // Non-admin with any_enabled=true sees read-only counters without reset button,
    // plus >4 mixed read groups (issues shown + healthy collapsed) and offline/unknown/dual badges.
    const mixedGroups = [
      {
        group: "flow",
        stale: true,
        consecutive_failures: 3,
        last_successful_read: NOW_ISO,
        last_attempt: NOW_ISO,
        last_error: "Timeout",
      },
      {
        group: "temperature",
        stale: false,
        consecutive_failures: 2,
        last_successful_read: NOW_ISO,
        last_attempt: NOW_ISO,
        last_error: "Retry",
      },
      ...["flow_control", "status", "air_quality", "filter"].map((group) => ({
        group,
        stale: false,
        consecutive_failures: 0,
        last_successful_read: NOW_ISO,
        last_attempt: NOW_ISO,
        last_error: null,
      })),
    ];

    const nonAdminCounters = mountCard<MeltemSystemHealthCard>(
      "mv-test-system-health-card",
      { show_header: true, default_expand_diagnostics: false },
      makeMockHass({
        callWS: async () =>
          makePayload({
            integration_url: null,
            repairs_url: null,
            gateway: makeSystemHealthGateway({ device_url: null }),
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
      expect(nonAdminCounters.shadowRoot?.querySelectorAll(".sh-unit-summary")).toHaveLength(3);
    });

    // Offline, Unknown, and Dual (Fault + Stale) badges rendered accurately.
    const summaryEls = Array.from(
      nonAdminCounters.shadowRoot?.querySelectorAll<HTMLButtonElement>(".sh-unit-summary") ?? [],
    );
    expect(
      Array.from(summaryEls[0].querySelectorAll(".mv-chip.is-compact")).map((el) =>
        el.textContent?.trim(),
      ),
    ).toEqual(["Stale", "Fault"]);
    expect(summaryEls[1].textContent).toContain("Offline");
    expect(summaryEls[2].textContent).toContain("Unknown");

    // >4 mixed groups: 2 issue groups shown immediately; 4 healthy groups behind toggle button.
    summaryEls[0].click();
    await nonAdminCounters.updateComplete;
    expect(nonAdminCounters.shadowRoot?.querySelectorAll(".sh-group-row")).toHaveLength(2);
    expect(nonAdminCounters.shadowRoot?.querySelector(".sh-groups-toggle")?.textContent).toContain(
      "Show all 6 groups",
    );

    // Non-admin cumulative disclosure opens with counters & NO reset button, and setConfig preserves manual toggle.
    nonAdminCounters.shadowRoot?.querySelector<HTMLButtonElement>(".mv-disclosure-btn")?.click();
    await nonAdminCounters.updateComplete;
    expect(nonAdminCounters.shadowRoot?.querySelector(".sh-cum-grid")).not.toBeNull();
    expect(nonAdminCounters.shadowRoot?.querySelector(".sh-reset-trigger")).toBeNull();

    // Display-only setConfig preserves expanded state; changing default_expand_diagnostics updates it.
    nonAdminCounters.setConfig({ show_header: false, default_expand_diagnostics: false });
    await nonAdminCounters.updateComplete;
    expect(nonAdminCounters.shadowRoot?.querySelector(".mv-disclosure-body")).not.toBeNull();
    nonAdminCounters.setConfig({ show_header: false, default_expand_diagnostics: true });
    await nonAdminCounters.updateComplete;
    expect(nonAdminCounters.shadowRoot?.querySelector(".mv-disclosure-body")).not.toBeNull();
    nonAdminCounters.remove();

    // _confirmReset clears when reset_button_entity_id disappears, German error fallback, and disconnect guard.
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");

    let rejectPendingReset!: (err: unknown) => void;
    let resetAttempt = 0;
    const callService = vi.fn(() => {
      resetAttempt += 1;
      if (resetAttempt === 1) {
        return Promise.reject({});
      }
      return new Promise<void>((_, rej) => {
        rejectPendingReset = rej;
      });
    });

    const withResetPayload = makePayload({
      language: "de",
      cumulative: makeSystemHealthCumulative({
        any_enabled: true,
        modbus_attempts_total: 10,
        modbus_failures_total: 0,
        link_recycles_total: 0,
        failed_read_groups_total: 0,
        write_issues_total: 0,
        reset_button_entity_id: "button.gw_reset",
        entities: { gateway_reset_diagnostics: "button.gw_reset" },
      }),
    });
    const { hass: resetHass, push: pushHealth } = makeSubHass(withResetPayload, { callService });
    const resetCard = mountCard<MeltemSystemHealthCard>(
      "mv-test-system-health-card",
      { show_header: true, default_expand_diagnostics: true, language: "de" },
      resetHass,
    );

    try {
      await vi.waitFor(() => {
        expect(resetCard.shadowRoot?.querySelector(".sh-reset-trigger")).not.toBeNull();
      });

      // Open confirm bar, then push payload without reset_button_entity_id -> _confirmReset clears!
      resetCard.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger")?.click();
      await resetCard.updateComplete;
      expect(resetCard.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();
      pushHealth({
        ...withResetPayload,
        cumulative: { ...withResetPayload.cumulative, reset_button_entity_id: null },
      });
      await resetCard.updateComplete;
      expect(resetCard.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();

      // Restore reset button; failing reset with empty object produces German fallback toast.
      pushHealth(withResetPayload);
      await resetCard.updateComplete;
      resetCard.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger")?.click();
      await resetCard.updateComplete;
      resetCard.shadowRoot?.querySelector<HTMLButtonElement>(".sh-confirm-submit")?.click();
      await vi.waitFor(() => {
        expect(toasts.events.map((e) => e.message)).toContain("Unbekannter Fehler");
      });

      // Disconnect mid-flight reset -> late rejection suppressed and _resetting cleared.
      toasts.events.length = 0;
      resetCard.shadowRoot?.querySelector<HTMLButtonElement>(".sh-confirm-submit")?.click();
      await resetCard.updateComplete;
      resetCard.remove();
      rejectPendingReset(new Error("late failure"));
      await Promise.resolve();
      expect(toasts.events).toEqual([]);
    } finally {
      toasts.stop();
    }
  });

  it("uses phrasing <span> inside button.sh-unit-summary and keeps persistent live callout regions mounted", async () => {
    const healthyPayload = makePayload({
      gateway: makeSystemHealthGateway({ last_job_error: null }),
      units: [makeUnit({ key: "slave_2", name: "Living", last_room_error: null })],
    });
    const { hass, push } = makeSubHass(healthyPayload);
    const card = mountCard<MeltemSystemHealthCard>(
      "mv-test-system-health-card",
      { show_header: true },
      hass,
    );

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".sh-unit-summary")).not.toBeNull();
    });
    await card.updateComplete;

    // Zero block <div> elements inside <button class="sh-unit-summary">.
    const summaryBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(".sh-unit-summary")!;
    expect(summaryBtn.querySelectorAll("div")).toHaveLength(0);
    expect(summaryBtn.querySelector("span.sh-unit-left")).not.toBeNull();
    expect(summaryBtn.querySelector("span.sh-unit-text")).not.toBeNull();
    expect(summaryBtn.querySelector("span.sh-unit-name-line")).not.toBeNull();
    expect(summaryBtn.querySelector("span.sh-unit-right")).not.toBeNull();

    // Persistent live-region callout wrapper mounted with .is-empty when healthy, then populated on error.
    const gwCalloutLive = card.shadowRoot?.querySelector(
      '.sh-col-gateway .sh-callout-live[role="status"]',
    );
    expect(gwCalloutLive).not.toBeNull();
    expect(gwCalloutLive?.classList.contains("is-empty")).toBe(true);
    expect(card.shadowRoot?.querySelector(".sh-callout")).toBeNull();

    summaryBtn.click();
    await card.updateComplete;
    const unitCalloutLive = card.shadowRoot?.querySelector(
      '.sh-unit-details .sh-callout-live[role="status"]',
    );
    expect(unitCalloutLive?.classList.contains("is-empty")).toBe(true);

    push(
      makePayload({
        gateway: makeSystemHealthGateway({ last_job_error: "Modbus timeout" }),
        units: [makeUnit({ key: "slave_2", name: "Living", last_room_error: "CRC error" })],
      }),
    );
    await card.updateComplete;
    expect(gwCalloutLive?.classList.contains("is-empty")).toBe(false);
    expect(gwCalloutLive?.querySelector(".sh-callout")?.textContent).toContain("Modbus timeout");
    expect(unitCalloutLive?.classList.contains("is-empty")).toBe(false);
    expect(unitCalloutLive?.querySelector(".sh-callout")?.textContent).toContain("CRC error");
  });

  it("dismisses reset confirm bar on document-level Escape even when focus moved outside, ignoring while resetting", async () => {
    let resolveReset!: () => void;
    const callService = vi.fn(
      () =>
        new Promise<void>((res) => {
          resolveReset = res;
        }),
    );
    const payload = makePayload({
      cumulative: makeSystemHealthCumulative({
        any_enabled: true,
        reset_button_entity_id: "button.gw_reset",
        entities: { gateway_reset_diagnostics: "button.gw_reset" },
      }),
    });
    const { hass } = makeSubHass(payload, { callService });
    const card = mountCard<MeltemSystemHealthCard>(
      "mv-test-system-health-card",
      { show_header: true, default_expand_diagnostics: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".sh-reset-trigger")).not.toBeNull();
    });

    // Open confirm bar, move focus outside shadow DOM, press Escape on document -> dismisses cleanly.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();
    const outsideBtn = document.createElement("button");
    document.body.appendChild(outsideBtn);
    outsideBtn.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();

    // While reset is in flight, document-level Escape must be ignored.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger")?.click();
    await card.updateComplete;
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-confirm-submit")?.click();
    await card.updateComplete;
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();

    resolveReset();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    });
    outsideBtn.remove();
  });

  it("exposes static metadata, sizing, display-only setConfig guard, and malformed YAML normalization", async () => {
    expect(MeltemSystemHealthCard.getStubConfig()).toEqual({
      type: "custom:meltem-system-health-card",
      show_header: true,
    });
    const form = MeltemSystemHealthCard.getConfigForm();
    expect(form.schema.map((f) => f.name)).toEqual([
      "show_header",
      "default_expand_diagnostics",
      "room_navigation_enabled",
    ]);

    const callWS = mockCallWS(async (msg) =>
      makePayload({
        language: typeof msg.language === "string" ? msg.language : "en",
        cumulative: makeSystemHealthCumulative({
          any_enabled: true,
          reset_button_entity_id: "button.gw_reset",
          entities: { gateway_reset_diagnostics: "button.gw_reset" },
        }),
      }),
    );

    const card = mountCard<MeltemSystemHealthCard>(
      "mv-test-system-health-card",
      { show_header: true, default_expand_diagnostics: true },
      makeMockHass({ callWS }),
    );
    expect(card.getCardSize()).toBe(5);
    expect(card.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".sh-reset-trigger")).not.toBeNull();
    });
    expect(callWS).toHaveBeenCalledTimes(1);

    // Open confirm bar, then perform display-only setConfig updates -> no extra WS call, bar preserved.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector("#sh-reset-confirm-bar")).not.toBeNull();

    card.setConfig({
      show_header: false,
      default_expand_diagnostics: true,
      room_navigation_enabled: true,
    });
    await card.updateComplete;
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(card.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
    expect(card.shadowRoot?.querySelector("#sh-reset-confirm-bar")).not.toBeNull();

    // Changing default_expand_diagnostics from true -> false collapses disclosure and closes confirm bar.
    card.setConfig({
      show_header: true,
      default_expand_diagnostics: false,
    });
    await card.updateComplete;
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(card.shadowRoot?.querySelector(".mv-disclosure-body")).toBeNull();
    expect(card.shadowRoot?.querySelector("#sh-reset-confirm-bar")).toBeNull();

    // Malformed YAML values (arrays, stringified booleans, blank language) normalize safely.
    card.setConfig([] as unknown as Record<string, unknown>);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-card-header")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-disclosure-body")).toBeNull();

    card.setConfig({
      show_header: "false",
      default_expand_diagnostics: "false",
      room_navigation_enabled: "true",
      language: "   ",
    } as unknown as Record<string, unknown>);
    await card.updateComplete;
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(card.shadowRoot?.querySelector(".mv-card-header")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-disclosure-body")).toBeNull();

    // Changing effective language DOES trigger a WS refresh with the new language.
    card.setConfig({ language: "de" });
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledTimes(2);
      expect(card.shadowRoot?.querySelector(".mv-card-title")?.textContent?.trim()).toBe(
        "System- & Modbus-Status",
      );
    });
    card.remove();
  });

  it("cleans transient state on hass detach, disconnect/reconnect, entry switch, unit removal, and gates 10s ticks", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW_MS);

    let resolveReset!: () => void;
    const callService = vi.fn(
      () =>
        new Promise<void>((res) => {
          resolveReset = res;
        }),
    );

    const basePayload = makePayload({
      entry_id: "entry_a",
      gateway: makeSystemHealthGateway({ last_answer_iso: null }),
      units: [
        makeUnit({
          key: "slave_2",
          name: "Living Room",
          last_successful_update: null,
          read_groups: ["flow", "flow_control", "status", "temperature", "air_quality"].map(
            (group) => ({
              group,
              stale: false,
              consecutive_failures: 0,
              last_successful_read: "2026-12-22T19:59:55Z",
              last_attempt: NOW_ISO,
              last_error: null,
            }),
          ),
        }),
        makeUnit({
          key: "slave_3",
          name: "Bath",
          last_successful_update: "2026-12-22T19:59:55Z",
          read_groups: [],
        }),
      ],
      cumulative: makeSystemHealthCumulative({
        any_enabled: true,
        reset_button_entity_id: "button.gw_reset",
        entities: { gateway_reset_diagnostics: "button.gw_reset" },
      }),
    });
    const { hass, push } = makeSubHass(basePayload, { callService });
    const card: MeltemSystemHealthCard = mountCard<MeltemSystemHealthCard>(
      "mv-test-system-health-card",
      { show_header: true, default_expand_diagnostics: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll(".sh-unit-summary")).toHaveLength(2);
    });

    // When gateway last_answer_iso is null and no unit is expanded, 10s ticks do not force updates.
    const renderSpy = vi.spyOn(card as unknown as { render: () => unknown }, "render");
    renderSpy.mockClear();
    vi.advanceTimersByTime(20_000);
    await card.updateComplete;
    expect(renderSpy).not.toHaveBeenCalled();

    // Expanding Living Room (all 5 healthy groups collapsed, last_successful_update=null) still has no visible timestamps.
    card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".sh-unit-summary")[0]?.click();
    await card.updateComplete;
    renderSpy.mockClear();
    vi.advanceTimersByTime(10_000);
    await card.updateComplete;
    expect(renderSpy).not.toHaveBeenCalled();

    // Expanding all 5 healthy groups reveals timestamps and immediately refreshes relative ages.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-groups-toggle")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".sh-group-age")?.textContent?.trim()).toBe("35 s ago");
    vi.advanceTimersByTime(10_000);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".sh-group-age")?.textContent?.trim()).toBe("45 s ago");

    // Also verify Bath (with last_successful_update) ticks cleanly when expanded.
    card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".sh-unit-summary")[1]?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".sh-unit-details")).toHaveLength(2);

    // Removing Bath from payload prunes its expanded state; re-adding it later starts collapsed.
    push({ ...basePayload, units: [basePayload.units[0]] });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".sh-unit-details")).toHaveLength(1);
    push(basePayload);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".sh-unit-details")).toHaveLength(1);

    // Entry switch clears expanded units/read groups, closes confirm bar, and aborts in-flight reset.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger")?.click();
    await card.updateComplete;
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-confirm-submit")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".sh-confirm-submit")?.getAttribute("aria-busy")).toBe(
      "true",
    );

    push({ ...basePayload, entry_id: "entry_b" });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".sh-unit-details")).toHaveLength(0);
    expect(card.shadowRoot?.querySelector("#sh-reset-confirm-bar")).toBeNull();
    resolveReset();
    await Promise.resolve();

    // Disconnect closes open confirm bar; reconnect restarts clock cleanly without restoring confirm bar.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector("#sh-reset-confirm-bar")).not.toBeNull();
    card.remove();
    document.body.appendChild(card);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector("#sh-reset-confirm-bar")).toBeNull();

    // Detaching hass clears confirm bar and detaches Escape handling.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector("#sh-reset-confirm-bar")).not.toBeNull();
    card.hass = null;
    await card.updateComplete;
    expect(card.hass).toBeUndefined();
    expect(card.shadowRoot?.querySelector("#sh-reset-confirm-bar")).toBeNull();

    renderSpy.mockRestore();
    card.remove();
  });

  it("handles aria-busy across disclosure collapse, modifier Escape keys, focus restoration, and non-stealing focus", async () => {
    let resolveReset!: () => void;
    let rejectReset!: (err: unknown) => void;
    let callCount = 0;
    const callService = vi.fn(() => {
      callCount += 1;
      if (callCount === 1) {
        return new Promise<void>((res) => {
          resolveReset = res;
        });
      }
      return new Promise<void>((_, rej) => {
        rejectReset = rej;
      });
    });

    const payload = makePayload({
      cumulative: makeSystemHealthCumulative({
        any_enabled: true,
        reset_button_entity_id: "button.gw_reset",
        entities: { gateway_reset_diagnostics: "button.gw_reset" },
      }),
    });
    const { hass, push } = makeSubHass(payload, { callService });
    const card = mountCard<MeltemSystemHealthCard>(
      "mv-test-system-health-card",
      { show_header: true, default_expand_diagnostics: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".sh-reset-trigger")).not.toBeNull();
    });

    // Confirm bar wires aria-describedby to prompt text and ignores modified/repeated Escape.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger")?.click();
    await card.updateComplete;
    const confirmBar = card.shadowRoot?.querySelector<HTMLElement>("#sh-reset-confirm-bar");
    expect(confirmBar?.getAttribute("aria-describedby")).toBe("sh-reset-confirm-prompt");
    expect(card.shadowRoot?.querySelector("#sh-reset-confirm-prompt")?.textContent).toContain(
      "Reset all persisted",
    );
    confirmBar?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", ctrlKey: true, bubbles: true }),
    );
    confirmBar?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", repeat: true, bubbles: true }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector("#sh-reset-confirm-bar")).not.toBeNull();

    // Start reset, collapse & re-expand disclosure mid-flight -> trigger button stays disabled with aria-busy.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-confirm-submit")?.click();
    await card.updateComplete;
    card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-disclosure-btn")?.click();
    await card.updateComplete;
    card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-disclosure-btn")?.click();
    await card.updateComplete;
    const busyTrigger = card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger");
    expect(busyTrigger?.disabled).toBe(true);
    expect(busyTrigger?.getAttribute("aria-busy")).toBe("true");

    // External focus must not be stolen when reset completes.
    const outsideBtn = document.createElement("button");
    document.body.appendChild(outsideBtn);
    outsideBtn.focus();
    resolveReset();
    await vi.waitFor(() => {
      expect(busyTrigger?.disabled).toBe(false);
    });
    expect(document.activeElement).toBe(outsideBtn);

    // Failed reset while focus is inside confirm bar restores focus onto submit button after re-enable.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger")?.click();
    await card.updateComplete;
    const submitBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(".sh-confirm-submit")!;
    submitBtn.focus();
    submitBtn.click();
    await card.updateComplete;
    rejectReset(new Error("Service unavailable"));
    await vi.waitFor(() => {
      expect(submitBtn.disabled).toBe(false);
    });
    await card.updateComplete;
    expect(card.shadowRoot?.activeElement?.classList.contains("sh-confirm-submit")).toBe(true);

    // Removing reset_button_entity_id while focus is inside confirm bar restores focus to disclosure button.
    push({
      ...payload,
      cumulative: { ...payload.cumulative, reset_button_entity_id: null },
    });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector("#sh-reset-confirm-bar")).toBeNull();
    expect(card.shadowRoot?.activeElement?.classList.contains("mv-disclosure-btn")).toBe(true);

    outsideBtn.remove();
    card.remove();
  });

  it("sanitizes non-finite metrics, whitespace strings, unsafe URLs, and exposes DIN 5008 + WCAG 2.5.3 ARIA semantics", async () => {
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
            {
              group: "flow",
              stale: false,
              consecutive_failures: 0,
              last_successful_read: NOW_ISO,
              last_attempt: NOW_ISO,
              last_error: "   ",
            },
            {
              group: "status",
              stale: true,
              consecutive_failures: Number.POSITIVE_INFINITY,
              last_successful_read: NOW_ISO,
              last_attempt: NOW_ISO,
              last_error: "Timeout",
            },
          ],
          recent_writes: [
            {
              write_key: "airflow_levels",
              status: "confirmed",
              last_error: "   ",
            },
          ],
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
            {
              group: "flow",
              stale: true,
              consecutive_failures: 1234,
              last_successful_read: NOW_ISO,
              last_attempt: NOW_ISO,
              last_error: null,
            },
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

    const card = mountCard<MeltemSystemHealthCard>(
      "mv-test-system-health-card",
      {
        show_header: true,
        default_expand_diagnostics: true,
        room_navigation_enabled: true,
        language: "de",
      },
      makeMockHass({ language: "de", callWS: async () => edgePayload }),
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll(".sh-unit-summary")).toHaveLength(3);
    });

    // Unsafe admin/gateway links are omitted; whitespace entity IDs render static tiles/chips (not dead buttons).
    expect(card.shadowRoot?.querySelector(".sh-links-footer")).toBeNull();
    expect(card.shadowRoot?.querySelectorAll("button.mv-kpi-tile")).toHaveLength(0);
    expect(card.shadowRoot?.querySelector(".sh-col-gateway .sh-chip-row")).toBeNull();
    expect(card.shadowRoot?.querySelector(".sh-col-gateway .sh-callout")).toBeNull();
    const kpiVals = Array.from(
      card.shadowRoot?.querySelectorAll(".sh-kpi-grid .mv-kpi-val") ?? [],
    ).map((el) => el.textContent?.trim());
    expect(kpiVals).toEqual(["—", "—", "—", "—"]);

    // Sections expose landmark headings and lists expose list/listitem semantics.
    expect(
      card.shadowRoot?.querySelector('section[aria-labelledby="sh-gateway-heading"]'),
    ).not.toBeNull();
    expect(
      card.shadowRoot?.querySelector('section[aria-labelledby="sh-units-heading"]'),
    ).not.toBeNull();
    expect(card.shadowRoot?.querySelector('.mv-bordered-list[role="list"]')).not.toBeNull();
    expect(card.shadowRoot?.querySelectorAll('.mv-bordered-row[role="listitem"]')).toHaveLength(3);

    // Unknown + stale unit displays both [Veraltet] and [Wartet]; offline + fault displays [Störung] + [Offline].
    const summaries = Array.from(
      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".sh-unit-summary") ?? [],
    );
    expect(
      Array.from(summaries[0].querySelectorAll(".mv-chip.is-compact")).map((el) =>
        el.textContent?.trim(),
      ),
    ).toEqual(["Veraltet", "Wartet"]);
    expect(summaries[0].querySelector(".sh-unit-slave")).toBeNull();
    expect(summaries[0].querySelector(".sh-unit-sub")).toBeNull();
    expect(
      Array.from(summaries[1].querySelectorAll(".mv-chip.is-compact")).map((el) =>
        el.textContent?.trim(),
      ),
    ).toEqual(["Störung", "Offline"]);
    expect(summaries[1].querySelector(".sh-unit-sub")?.textContent?.trim()).toBe("−60\u00a0dBm");
    expect(summaries[2].querySelector(".sh-unit-sub")?.textContent?.trim()).toBe(
      "Funk 1\u00a0Min.",
    );

    // Expand all 3 units to check sanitized details, DIN 5008 failure count, lists, and WCAG 2.5.3 labels.
    for (const s of summaries) s.click();
    await card.updateComplete;

    const details = Array.from(card.shadowRoot?.querySelectorAll(".sh-unit-details") ?? []);
    expect(details).toHaveLength(3);
    // Unit 1: blank errors omitted, unsafe device_url omitted, scoped German link label, read-group & write list roles.
    expect(details[0].querySelector(".sh-callout")).toBeNull();
    expect(details[0].querySelector(".sh-chip-row")).toBeNull();
    expect(details[0].querySelector(".sh-write-err")).toBeNull();
    expect(details[0].querySelector('.sh-group-grid[role="list"]')).not.toBeNull();
    expect(details[0].querySelector('.sh-writes-list[role="list"]')).not.toBeNull();
    expect(details[0].querySelector(".sh-group-meta")?.textContent?.trim()).toBe("Timeout");
    const unit1Links = Array.from(details[0].querySelectorAll<HTMLAnchorElement>("a"));
    expect(unit1Links).toHaveLength(1);
    expect(unit1Links[0].getAttribute("aria-label")).toBe("Raum öffnen – Wohnzimmer");

    // Unit 2: offline connectivity chip (error), unknown data_health chip, scoped unit labels on chips & device link.
    const unit2ChipLabels = Array.from(
      details[1].querySelectorAll<HTMLButtonElement>(".sh-chip-row button"),
    ).map((b) => b.getAttribute("aria-label"));
    expect(unit2ChipLabels).toContain("Getrennt – Bad");
    expect(unit2ChipLabels).toContain("Datenstatus – Bad");
    const unit2DeviceLink =
      details[1].querySelectorAll<HTMLAnchorElement>(".sh-detail-actions a")[1];
    expect(unit2DeviceLink?.getAttribute("aria-label")).toBe("Geräteseite – Bad");

    // Unit 3: no telemetry chips, no detail actions, DIN 5008 grouped failure count ("1.234 Fehler").
    expect(details[2].querySelector(".sh-detail-actions")).toBeNull();
    expect(details[2].querySelector(".sh-group-meta")?.textContent?.trim()).toBe("1.234 Fehler");

    // Cumulative disclosure hides invalid period_started_at, non-finite counters, and blank reset entity.
    expect(card.shadowRoot?.querySelector(".sh-cum-grid")).toBeNull();
    expect(card.shadowRoot?.querySelector(".sh-reset-trigger")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-disclosure-body")?.textContent).not.toContain(
      "Zeitraum seit",
    );
    card.remove();

    // DIN 5008 thousands formatting for large gateway response time / backoff / reported count, and tiny backoff clamp.
    const largeGwCard = mountCard<MeltemSystemHealthCard>(
      "mv-test-system-health-card",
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
            units: [makeUnit({ name: "   ", navigation_path: "", device_url: null })],
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(largeGwCard.shadowRoot?.querySelector(".sh-kpi-grid")).not.toBeNull();
    });
    expect(largeGwCard.shadowRoot?.querySelector(".sh-kpi-grid")?.textContent).toContain(
      "1.250\u00a0ms",
    );
    expect(largeGwCard.shadowRoot?.querySelector(".sh-kpi-sub")?.textContent).toContain("1.000");
    const gwChipText =
      largeGwCard.shadowRoot?.querySelector(".sh-col-gateway .sh-chip-row")?.textContent ?? "";
    expect(gwChipText).toContain("Wartezeit: 1\u00a0s");
    expect(gwChipText).toContain("Timeouts: 1.234");

    // Blank unit name omits suffix cleanly on fallback Open details button.
    largeGwCard.shadowRoot?.querySelector<HTMLButtonElement>(".sh-unit-summary")?.click();
    await largeGwCard.updateComplete;
    const blankNameDetailsBtn = largeGwCard.shadowRoot?.querySelector<HTMLButtonElement>(
      ".sh-detail-actions button",
    );
    expect(blankNameDetailsBtn?.hasAttribute("aria-label")).toBe(false);
    largeGwCard.remove();
  });
});
