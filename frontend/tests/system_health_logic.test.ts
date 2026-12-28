import { describe, expect, it } from "vitest";

import {
  classifyReadGroup,
  formatAgeSeconds,
  formatRelativeAge,
  formatShortDate,
  formatWriteKeyLabel,
  overallSystemHealth,
  partitionReadGroups,
  readGroupLabel,
  sortUnitsByUrgency,
  successRateTone,
  systemHealthBadgeTone,
  transportLabelKey,
  unitHasFault,
  unitHasWriteIssue,
  unitHealthStatus,
  unitNeedsAttention,
  unitUrgencyRank,
  unitWriteIssueTone,
  writeStatusBadge,
} from "../src/cards/system_health/system-health-logic.ts";
import type { WriteStatusKind } from "../src/generated/ws_types.ts";
import {
  makeSystemHealthPayload as makePayload,
  makeSystemHealthReadGroup as makeReadGroup,
  makeSystemHealthGateway,
  makeSystemHealthUnit as makeUnit,
  makeSystemHealthWriteItem as makeWriteItem,
  TEST_NOW_ISO as NOW_ISO,
  TEST_NOW_MS as NOW_MS,
} from "./helpers/fixtures.ts";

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

    // Terminal write issues escalate overall health to attention while confirmed/pending stay healthy.
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit({ recent_writes: [makeWriteItem({ status: "failed" })] })],
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit({ recent_writes: [makeWriteItem({ status: "mismatch" })] })],
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          units: [makeUnit({ recent_writes: [makeWriteItem({ status: "confirmed" })] })],
        }),
      ),
    ).toBe("healthy");

    expect(systemHealthBadgeTone("offline")).toBe("error");
    expect(systemHealthBadgeTone("attention")).toBe("warn");
    expect(systemHealthBadgeTone("waiting")).toBe("info");
    expect(systemHealthBadgeTone("healthy")).toBe("primary");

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

  it("classifies unit write issues, triage attention, and stable urgency sort order", () => {
    const okA = makeUnit({ key: "slave_2", name: "Living" });
    const okB = makeUnit({ key: "slave_3", name: "Bedroom" });
    const unknownUnit = makeUnit({
      key: "slave_4",
      name: "Waiting",
      available: false,
      connectivity: null,
    });
    const staleA = makeUnit({ key: "slave_5", name: "Stale A", data_health_stale: true });
    const staleUnknown = makeUnit({
      key: "slave_6",
      name: "Stale Unknown",
      available: false,
      connectivity: null,
      data_health_stale: true,
    });
    const writeWarn = makeUnit({
      key: "slave_7",
      name: "Write Mismatch",
      recent_writes: [makeWriteItem({ status: "mismatch" })],
    });
    const writeUnconfirmed = makeUnit({
      key: "slave_8",
      name: "Write Unconfirmed",
      recent_writes: [makeWriteItem({ status: "unconfirmed" })],
    });
    const writeFailed = makeUnit({
      key: "slave_9",
      name: "Write Failed",
      recent_writes: [makeWriteItem({ status: "mismatch" }), makeWriteItem({ status: "failed" })],
    });
    const faultUnit = makeUnit({ key: "slave_10", name: "Fault", device_fault: true });
    const offlineUnit = makeUnit({
      key: "slave_11",
      name: "Offline",
      available: false,
      connectivity: false,
    });

    expect(unitHasWriteIssue(okA)).toBe(false);
    expect(unitWriteIssueTone(okA)).toBeNull();
    expect(
      unitHasWriteIssue(
        makeUnit({
          recent_writes: [
            makeWriteItem({ status: "confirmed" }),
            makeWriteItem({ status: "pending" }),
            makeWriteItem({ status: "unverifiable" }),
            makeWriteItem({ status: "superseded" }),
          ],
        }),
      ),
    ).toBe(false);
    expect(unitHasWriteIssue(writeWarn)).toBe(true);
    expect(unitWriteIssueTone(writeWarn)).toBe("warn");
    expect(unitHasWriteIssue(writeUnconfirmed)).toBe(true);
    expect(unitWriteIssueTone(writeUnconfirmed)).toBe("warn");
    expect(unitHasWriteIssue(writeFailed)).toBe(true);
    expect(unitWriteIssueTone(writeFailed)).toBe("error");

    expect(unitNeedsAttention(okA)).toBe(false);
    expect(unitNeedsAttention(unknownUnit)).toBe(false);
    expect(unitNeedsAttention(staleA)).toBe(true);
    expect(unitNeedsAttention(staleUnknown)).toBe(true);
    expect(unitNeedsAttention(writeWarn)).toBe(true);
    expect(unitNeedsAttention(faultUnit)).toBe(true);
    expect(unitNeedsAttention(offlineUnit)).toBe(true);

    expect(unitUrgencyRank(offlineUnit)).toBe(0);
    expect(unitUrgencyRank(faultUnit)).toBe(1);
    expect(unitUrgencyRank(writeWarn)).toBe(2);
    expect(unitUrgencyRank(staleA)).toBe(3);
    expect(unitUrgencyRank(staleUnknown)).toBe(3);
    expect(unitUrgencyRank(unknownUnit)).toBe(4);
    expect(unitUrgencyRank(okA)).toBe(5);

    // Preserves relative order within the same severity tier while promoting higher urgency first.
    const sorted = sortUnitsByUrgency([
      okA,
      staleA,
      unknownUnit,
      writeWarn,
      okB,
      faultUnit,
      staleUnknown,
      writeFailed,
      offlineUnit,
    ]);
    expect(sorted.map((u) => u.key)).toEqual([
      "slave_11", // offline (0)
      "slave_10", // fault (1)
      "slave_7", // write issue (2, first)
      "slave_9", // write issue (2, second)
      "slave_5", // stale (3, first)
      "slave_6", // stale unknown (3, second)
      "slave_4", // unknown (4)
      "slave_2", // ok (5, first)
      "slave_3", // ok (5, second)
    ]);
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
