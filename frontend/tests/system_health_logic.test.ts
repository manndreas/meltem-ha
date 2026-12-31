import { describe, expect, it } from "vitest";

import {
  classifyReadGroup,
  formatAgeSeconds,
  formatGatewayHardwareSubtitle,
  formatRelativeAge,
  formatShortDate,
  formatSignedDeviation,
  formatWriteKeyLabel,
  gatewayClockChipSpec,
  isGatewayTransportErrorKind,
  isPairingActive,
  isPairingResumable,
  normalizeSafeGitHubIssueUrl,
  overallSystemHealth,
  pairingCodeErrorLabelKey,
  pairingCountdown,
  pairingErrorMessage,
  pairingFailureKey,
  pairingProfileOptions,
  pairingStatusLabelKey,
  pairingStatusTone,
  parsePairingCode,
  partitionReadGroups,
  readGroupLabel,
  sanitizePairingCodeInput,
  selfTestHasIssues,
  selfTestOverallTone,
  selfTestProgress,
  selfTestReasonLabelKey,
  selfTestStepLabelKey,
  selfTestStepTargetAirflow,
  selfTestSummaryBadgeKey,
  selfTestVerdictLabelKey,
  selfTestVerdictTone,
  shouldShowReadGroupError,
  shouldSuppressUnitErrorCallout,
  sortUnitsByUrgency,
  successRateTone,
  systemHealthBadgeTone,
  transportErrorLabelKey,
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
  makeGatewayPairingPayload,
  makeSystemHealthPayload as makePayload,
  makeSystemHealthReadGroup as makeReadGroup,
  makeSystemHealthGateway,
  makeSystemHealthSelfTest,
  makeSystemHealthSelfTestUnit,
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
    expect(formatWriteKeyLabel("operation_mode", "en")).toBe("Operating mode");
    expect(formatWriteKeyLabel("operation_mode", "de")).toBe("Betriebsart");
    expect(formatWriteKeyLabel("preset_mode", "en")).toBe("Quick mode");
    expect(formatWriteKeyLabel("intensive", "de")).toBe("Intensiv");
    expect(formatWriteKeyLabel("time_program", "en")).toBe("Weekly schedule");
    expect(formatWriteKeyLabel("time_program", "de")).toBe("Wochenzeitprogramm");
    expect(formatWriteKeyLabel("device_setting:intensive_airflow", "en")).toBe(
      "Device setting (Intensive airflow)",
    );
    expect(formatWriteKeyLabel("device_setting:standby_pause_time", "de")).toBe(
      "Geräteeinstellung (Pausenzeit)",
    );
    expect(formatWriteKeyLabel("device_setting:keypad_enabled", "en")).toBe(
      "Device setting (Unit keypad)",
    );
    expect(formatWriteKeyLabel("device_setting:keypad_enabled", "de")).toBe(
      "Geräteeinstellung (Gerätetastenfeld)",
    );
    expect(formatWriteKeyLabel("device_setting:mode_led_on_time", "en")).toBe(
      "Device setting (Mode LED on-time)",
    );
    expect(formatWriteKeyLabel("device_setting:mode_led_on_time", "de")).toBe(
      "Geräteeinstellung (Modus-LED-Leuchtdauer)",
    );
    expect(formatWriteKeyLabel("device_setting:status_led_on_time", "en")).toBe(
      "Device setting (Status LED on-time)",
    );
    expect(formatWriteKeyLabel("device_setting:status_led_on_time", "de")).toBe(
      "Geräteeinstellung (Status-LED-Leuchtdauer)",
    );
    expect(formatWriteKeyLabel("device_setting:unknown_setting", "en")).toBe(
      "Device setting (unknown_setting)",
    );
    expect(formatWriteKeyLabel("device_setting:toString", "en")).toBe("Device setting (toString)");
    expect(formatWriteKeyLabel("device_setting:__proto__", "de")).toBe(
      "Geräteeinstellung (__proto__)",
    );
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
    expect(formatWriteKeyLabel("device_setting:", "en")).toBe("device_setting:");
    expect(formatWriteKeyLabel("device_setting:   ", "de")).toBe("device_setting:   ");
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

  it("validates safe GitHub issue URLs and rejects unsafe or malformed values", () => {
    const valid = "https://github.com/manndreas/meltem-ha/issues/new?template=bug_report.yml";
    expect(normalizeSafeGitHubIssueUrl(valid)).toBe(valid);
    expect(normalizeSafeGitHubIssueUrl(`  ${valid}  `)).toBe(valid);

    expect(normalizeSafeGitHubIssueUrl(null)).toBeNull();
    expect(normalizeSafeGitHubIssueUrl(undefined)).toBeNull();
    expect(normalizeSafeGitHubIssueUrl("")).toBeNull();
    expect(normalizeSafeGitHubIssueUrl("   ")).toBeNull();
    expect(
      normalizeSafeGitHubIssueUrl("http://github.com/manndreas/meltem-ha/issues/new"),
    ).toBeNull();
    expect(normalizeSafeGitHubIssueUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeSafeGitHubIssueUrl("https://evil.example/issues/new")).toBeNull();
    expect(normalizeSafeGitHubIssueUrl("https://github.com.evil.example/issues/new")).toBeNull();
    expect(normalizeSafeGitHubIssueUrl("https://github.com/a\\b")).toBeNull();
    expect(normalizeSafeGitHubIssueUrl("https://github.com/a\nb")).toBeNull();
    expect(normalizeSafeGitHubIssueUrl("https://github.com/a\x00b")).toBeNull();
    expect(normalizeSafeGitHubIssueUrl("https://user@github.com/manndreas/meltem-ha")).toBeNull();
    expect(
      normalizeSafeGitHubIssueUrl("https://user:pass@github.com/manndreas/meltem-ha"),
    ).toBeNull();
    expect(normalizeSafeGitHubIssueUrl("https://[invalid-host")).toBeNull();
    expect(normalizeSafeGitHubIssueUrl("https:github.com/manndreas/meltem-ha")).toBeNull();
  });

  it("classifies self-test status tones, summary badges, verdicts, steps, progress, reasons, and deviations", () => {
    const passUnit = makeSystemHealthSelfTestUnit({ verdict: "pass", restored: true });
    const warnUnit = makeSystemHealthSelfTestUnit({ verdict: "warn", restored: true });
    const failUnit = makeSystemHealthSelfTestUnit({ verdict: "fail", restored: true });
    const abortedUnit = makeSystemHealthSelfTestUnit({ verdict: "aborted", restored: true });
    const skippedUnit = makeSystemHealthSelfTestUnit({
      verdict: "skipped",
      restored: true,
      steps: [],
      skip_reason: "unit_unavailable",
    });
    const unrestoredUnit = makeSystemHealthSelfTestUnit({ verdict: "pass", restored: false });

    const idle = makeSystemHealthSelfTest({ status: "idle", units: [] });
    expect(selfTestOverallTone(idle)).toBeNull();
    expect(selfTestSummaryBadgeKey(idle)).toBeNull();

    const completedEmpty = makeSystemHealthSelfTest({ status: "completed", units: [] });
    expect(selfTestOverallTone(completedEmpty)).toBeNull();
    expect(selfTestSummaryBadgeKey(completedEmpty)).toBeNull();

    const running = makeSystemHealthSelfTest({ status: "running", units: [failUnit] });
    expect(selfTestOverallTone(running)).toBe("info");
    expect(selfTestSummaryBadgeKey(running)).toBe("selftest_status_running");

    const failedRun = makeSystemHealthSelfTest({ status: "failed", units: [] });
    expect(selfTestOverallTone(failedRun)).toBe("error");
    expect(selfTestSummaryBadgeKey(failedRun)).toBe("selftest_status_failed");

    const cancelledOk = makeSystemHealthSelfTest({ status: "cancelled", units: [abortedUnit] });
    expect(selfTestOverallTone(cancelledOk)).toBe("warn");
    expect(selfTestSummaryBadgeKey(cancelledOk)).toBe("selftest_status_cancelled");

    const cancelledFail = makeSystemHealthSelfTest({ status: "cancelled", units: [failUnit] });
    expect(selfTestOverallTone(cancelledFail)).toBe("error");
    expect(selfTestSummaryBadgeKey(cancelledFail)).toBe("selftest_status_cancelled");

    const cancelledUnrestored = makeSystemHealthSelfTest({
      status: "cancelled",
      units: [unrestoredUnit],
    });
    expect(selfTestOverallTone(cancelledUnrestored)).toBe("error");

    const completedPass = makeSystemHealthSelfTest({
      status: "completed",
      units: [passUnit, skippedUnit],
    });
    expect(selfTestOverallTone(completedPass)).toBe("ok");
    expect(selfTestSummaryBadgeKey(completedPass)).toBe("selftest_verdict_pass");

    const completedAllSkipped = makeSystemHealthSelfTest({
      status: "completed",
      units: [skippedUnit],
    });
    expect(selfTestOverallTone(completedAllSkipped)).toBe("muted");
    expect(selfTestSummaryBadgeKey(completedAllSkipped)).toBe("selftest_verdict_skipped");

    const completedWarn = makeSystemHealthSelfTest({
      status: "completed",
      units: [passUnit, warnUnit],
    });
    expect(selfTestOverallTone(completedWarn)).toBe("warn");
    expect(selfTestSummaryBadgeKey(completedWarn)).toBe("selftest_verdict_warn");

    const completedAborted = makeSystemHealthSelfTest({
      status: "completed",
      units: [abortedUnit],
    });
    expect(selfTestOverallTone(completedAborted)).toBe("warn");
    expect(selfTestSummaryBadgeKey(completedAborted)).toBe("selftest_verdict_warn");

    const completedFail = makeSystemHealthSelfTest({
      status: "completed",
      units: [warnUnit, failUnit],
    });
    expect(selfTestOverallTone(completedFail)).toBe("error");
    expect(selfTestSummaryBadgeKey(completedFail)).toBe("selftest_verdict_fail");

    const completedUnrestored = makeSystemHealthSelfTest({
      status: "completed",
      units: [unrestoredUnit],
    });
    expect(selfTestOverallTone(completedUnrestored)).toBe("error");
    expect(selfTestSummaryBadgeKey(completedUnrestored)).toBe("selftest_verdict_fail");

    // Verdicts and steps
    expect(selfTestVerdictTone("pass")).toBe("ok");
    expect(selfTestVerdictTone("warn")).toBe("warn");
    expect(selfTestVerdictTone("fail")).toBe("error");
    expect(selfTestVerdictTone("aborted")).toBe("warn");
    expect(selfTestVerdictTone("skipped")).toBe("muted");

    expect(selfTestVerdictLabelKey("pass")).toBe("selftest_verdict_pass");
    expect(selfTestVerdictLabelKey("warn")).toBe("selftest_verdict_warn");
    expect(selfTestVerdictLabelKey("fail")).toBe("selftest_verdict_fail");
    expect(selfTestVerdictLabelKey("aborted")).toBe("selftest_verdict_aborted");
    expect(selfTestVerdictLabelKey("skipped")).toBe("selftest_verdict_skipped");

    expect(selfTestStepLabelKey("low")).toBe("preset_low");
    expect(selfTestStepLabelKey("medium")).toBe("preset_medium");
    expect(selfTestStepLabelKey("high")).toBe("preset_high");

    expect(selfTestStepTargetAirflow("low")).toBe(20);
    expect(selfTestStepTargetAirflow("medium")).toBe(50);
    expect(selfTestStepTargetAirflow("high")).toBe(80);

    // Progress calculation
    expect(
      selfTestProgress(
        makeSystemHealthSelfTest({
          status: "running",
          total_units: 2,
          completed_units: 0,
          current_step: null,
        }),
      ),
    ).toEqual({ completedSteps: 0, totalSteps: 6, currentUnitIndex: 1 });
    expect(
      selfTestProgress(
        makeSystemHealthSelfTest({
          status: "running",
          total_units: 2,
          completed_units: 0,
          current_step: "low",
        }),
      ),
    ).toEqual({ completedSteps: 0, totalSteps: 6, currentUnitIndex: 1 });
    expect(
      selfTestProgress(
        makeSystemHealthSelfTest({
          status: "running",
          total_units: 2,
          completed_units: 0,
          current_step: "medium",
        }),
      ),
    ).toEqual({ completedSteps: 1, totalSteps: 6, currentUnitIndex: 1 });
    expect(
      selfTestProgress(
        makeSystemHealthSelfTest({
          status: "running",
          total_units: 2,
          completed_units: 1,
          current_step: "high",
        }),
      ),
    ).toEqual({ completedSteps: 5, totalSteps: 6, currentUnitIndex: 2 });
    expect(
      selfTestProgress(
        makeSystemHealthSelfTest({
          status: "running",
          total_units: 2,
          completed_units: 2,
          current_step: null,
        }),
      ),
    ).toEqual({ completedSteps: 6, totalSteps: 6, currentUnitIndex: 2 });
    expect(
      selfTestProgress(
        makeSystemHealthSelfTest({
          status: "running",
          total_units: 0,
          completed_units: Number.NaN,
          current_step: null,
        }),
      ),
    ).toEqual({ completedSteps: 0, totalSteps: 3, currentUnitIndex: 1 });

    // Reason key lookup
    const reasonCodes = [
      "unit_unavailable",
      "frost_protection_active",
      "unit_fault_active",
      "intensive_active",
      "state_unknown",
      "cancelled",
      "write_failed",
      "read_failed",
      "missing_measurement",
      "tolerance_warning",
      "tolerance_exceeded",
    ] as const;
    for (const code of reasonCodes) {
      expect(selfTestReasonLabelKey(code)).toBe(`selftest_reason_${code}`);
    }
    expect(selfTestReasonLabelKey("  cancelled  ")).toBe("selftest_reason_cancelled");
    expect(selfTestReasonLabelKey("unknown_reason")).toBeNull();
    expect(selfTestReasonLabelKey("toString")).toBeNull();
    expect(selfTestReasonLabelKey("constructor")).toBeNull();
    expect(selfTestReasonLabelKey("   ")).toBeNull();
    expect(selfTestReasonLabelKey(null)).toBeNull();
    expect(selfTestReasonLabelKey(undefined)).toBeNull();

    // Signed deviations
    expect(formatSignedDeviation(2, "en")).toBe("+2");
    expect(formatSignedDeviation(-4, "en")).toBe("−4");
    expect(formatSignedDeviation(0, "en")).toBe("0");
    expect(formatSignedDeviation(-0, "de")).toBe("0");
    expect(formatSignedDeviation(1200, "de")).toBe("+1.200");
    expect(formatSignedDeviation(-1200, "en")).toBe("−1,200");
    expect(formatSignedDeviation(null, "en")).toBe("");
    expect(formatSignedDeviation(undefined, "en")).toBe("");
    expect(formatSignedDeviation(Number.NaN, "en")).toBe("");
    expect(formatSignedDeviation(Number.POSITIVE_INFINITY, "en")).toBe("");

    // Issue detection
    expect(selfTestHasIssues(null)).toBe(false);
    expect(selfTestHasIssues(undefined)).toBe(false);
    expect(selfTestHasIssues(running)).toBe(false);
    expect(selfTestHasIssues(idle)).toBe(false);
    expect(selfTestHasIssues(completedPass)).toBe(false);
    expect(selfTestHasIssues(completedAllSkipped)).toBe(false);
    expect(selfTestHasIssues(completedWarn)).toBe(true);
    expect(selfTestHasIssues(completedAborted)).toBe(true);
    expect(selfTestHasIssues(completedFail)).toBe(true);
    expect(selfTestHasIssues(completedUnrestored)).toBe(true);
  });

  it("parses Meltem DataMatrix / R-codes with strict 1:1 parity to Python parse_pairing_code", () => {
    const validVectors = [
      [
        "VMD-22RPS44?R0A1B2C?S12345",
        {
          ok: true,
          serialInt: 0x0a1b2c,
          serialHex: "0A1B2C",
          appSetupCode: "R0A1B2C",
          detectedSeries: "m_wrg_ii",
        },
      ],
      [
        "  vmd-22res22?r00ff11\x1d\r\n ",
        {
          ok: true,
          serialInt: 0x00ff11,
          serialHex: "00FF11",
          appSetupCode: "R00FF11",
          detectedSeries: "m_wrg_s",
        },
      ],
      [
        "OTHER?R1234AB",
        {
          ok: true,
          serialInt: 0x1234ab,
          serialHex: "1234AB",
          appSetupCode: "R1234AB",
          detectedSeries: null,
        },
      ],
      [
        "r000001",
        {
          ok: true,
          serialInt: 1,
          serialHex: "000001",
          appSetupCode: "R000001",
          detectedSeries: null,
        },
      ],
      [
        "abcdef",
        {
          ok: true,
          serialInt: 0xabcdef,
          serialHex: "ABCDEF",
          appSetupCode: "RABCDEF",
          detectedSeries: null,
        },
      ],
    ] as const;

    for (const [raw, expected] of validVectors) {
      expect(parsePairingCode(raw)).toEqual(expected);
    }

    expect(sanitizePairingCodeInput("VMD-22RES22?R00FF11\x1d\t")).toBe("VMD-22RES22?R00FF11");
    expect(sanitizePairingCodeInput("  vmd-22res22?r00ff11\x1d\r\n ")).toBe("vmd-22res22?r00ff11");
    expect(sanitizePairingCodeInput("  \x00\x1d\x7f\t\n  ")).toBe("");

    const invalidVectors = [
      ["", "empty"],
      ["   \x1d\x00\n  ", "empty"],
      ["BRDG-02EM23?R0A1B2C", "gateway_code_scanned"],
      ["brdg-02em23?P123456", "gateway_code_scanned"],
      ["FOO?P0A1B2C", "gateway_code_scanned"],
      ["R000000", "invalid_zero_serial"],
      ["000000", "invalid_zero_serial"],
      ["VMD-22RPS44?R000000", "invalid_zero_serial"],
      ["NOT_A_CODE_SECRET_999", "invalid_format"],
      ["R12345", "invalid_format"],
      ["R1234567", "invalid_format"],
      ["VMD-22RPS44?X0A1B2C", "invalid_format"],
    ] as const;

    for (const [raw, errorCode] of invalidVectors) {
      expect(parsePairingCode(raw)).toEqual({ ok: false, errorCode });
    }

    expect(pairingCodeErrorLabelKey("empty")).toBe("pairing_code_err_empty");
    expect(pairingCodeErrorLabelKey("gateway_code_scanned")).toBe(
      "pairing_code_err_gateway_code_scanned",
    );
    expect(pairingCodeErrorLabelKey("invalid_format")).toBe("pairing_code_err_invalid_format");
    expect(pairingCodeErrorLabelKey("invalid_zero_serial")).toBe(
      "pairing_code_err_invalid_zero_serial",
    );
  });

  it("maps pairing status, errors, countdown, profile options, clock chips, and hardware subtitle", () => {
    expect(pairingStatusLabelKey("idle")).toBe("pairing_status_idle");
    expect(pairingStatusLabelKey("running")).toBe("pairing_status_running");
    expect(pairingStatusLabelKey("verifying")).toBe("pairing_status_verifying");
    expect(pairingStatusLabelKey("awaiting_completion")).toBe("pairing_status_awaiting_completion");
    expect(pairingStatusLabelKey("cancelled")).toBe("pairing_status_cancelled");
    expect(pairingStatusLabelKey("failed")).toBe("pairing_status_failed");

    expect(pairingStatusTone("idle")).toBe("muted");
    expect(pairingStatusTone("running")).toBe("info");
    expect(pairingStatusTone("verifying")).toBe("info");
    expect(pairingStatusTone("awaiting_completion")).toBe("ok");
    expect(pairingStatusTone("cancelled")).toBe("warn");
    expect(pairingStatusTone("failed")).toBe("error");

    expect(pairingErrorMessage("power_cycle_retry_s", "en")).toContain("M-WRG-S");
    expect(pairingErrorMessage("no_answer", "de")).toContain("5\u00a0Min.");
    expect(pairingErrorMessage("  timeout  ", "en")).toContain("timed out");
    expect(pairingErrorMessage("binding_error_102", "en")).toContain("15 unit slots");
    expect(pairingErrorMessage("node_list_full", "de")).toContain("15 Geräteplätze");
    expect(pairingErrorMessage("binding_error_103", "en")).toContain("already in use");
    expect(pairingErrorMessage("binding_error_103", "de")).toContain("bereits belegt");
    expect(pairingErrorMessage("binding_error_105", "en")).toContain("serial number");
    expect(pairingErrorMessage("binding_error_201", "de")).toContain("Geräteseriennummer");
    expect(pairingErrorMessage("invalid_serial", "en")).toContain("serial number");
    for (const rawCode of [
      "pairing_failed",
      "binding_error_199",
      "custom_code",
      "",
      null,
      undefined,
    ]) {
      const enMsg = pairingErrorMessage(rawCode, "en");
      const deMsg = pairingErrorMessage(rawCode, "de");
      expect(enMsg).toContain("Pairing could not be completed");
      expect(deMsg).toContain("Kopplung konnte nicht abgeschlossen werden");
      expect(enMsg).not.toMatch(/[a-z]+_[a-z0-9_]+/);
      expect(deMsg).not.toMatch(/[a-z]+_[a-z0-9_]+/);
    }

    expect(pairingFailureKey(null)).toBeNull();
    expect(pairingFailureKey(makeGatewayPairingPayload({ status: "running" }))).toBeNull();
    expect(
      pairingFailureKey(
        makeGatewayPairingPayload({
          status: "failed",
          started_at: "2026-12-22T19:59:00Z",
          finished_at: "2026-12-22T19:59:45Z",
          error_code: "no_answer",
          slave: 4,
        }),
      ),
    ).toBe("2026-12-22T19:59:00Z|2026-12-22T19:59:45Z|no_answer|4");

    expect(isPairingActive(null)).toBe(false);
    expect(isPairingActive(makeGatewayPairingPayload({ status: "idle" }))).toBe(false);
    expect(isPairingActive(makeGatewayPairingPayload({ status: "running" }))).toBe(true);
    expect(isPairingActive(makeGatewayPairingPayload({ status: "verifying" }))).toBe(true);
    expect(isPairingActive(makeGatewayPairingPayload({ status: "awaiting_completion" }))).toBe(
      false,
    );

    expect(isPairingResumable(null)).toBe(false);
    expect(isPairingResumable(makeGatewayPairingPayload({ status: "running" }))).toBe(true);
    expect(isPairingResumable(makeGatewayPairingPayload({ status: "awaiting_completion" }))).toBe(
      true,
    );
    expect(isPairingResumable(makeGatewayPairingPayload({ status: "failed" }))).toBe(false);

    // Countdown calculations use the active 45 s pass window (matching backend pass_started_at + 45 s)
    expect(
      pairingCountdown(
        makeGatewayPairingPayload({ status: "idle", expires_at_utc: "2026-12-22T20:01:00Z" }),
        NOW_MS,
      ),
    ).toEqual({ remainingSeconds: null, progressValue: null, progressMax: 100 });
    expect(
      pairingCountdown(
        makeGatewayPairingPayload({ status: "running", expires_at_utc: "2026-12-22T20:01:00Z" }),
        Number.NaN,
      ),
    ).toEqual({ remainingSeconds: null, progressValue: null, progressMax: 100 });
    expect(
      pairingCountdown(
        makeGatewayPairingPayload({ status: "running", expires_at_utc: null }),
        NOW_MS,
      ),
    ).toEqual({ remainingSeconds: null, progressValue: null, progressMax: 100 });
    expect(
      pairingCountdown(
        makeGatewayPairingPayload({
          status: "running",
          started_at: "2026-12-22T19:59:30Z",
          expires_at_utc: "2026-12-22T20:00:15Z",
          total_passes: 1,
        }),
        NOW_MS,
      ),
    ).toEqual({ remainingSeconds: 15, progressValue: 30, progressMax: 45 });
    expect(
      pairingCountdown(
        makeGatewayPairingPayload({
          status: "running",
          started_at: "2026-12-22T19:59:00Z",
          expires_at_utc: "2026-12-22T20:00:30Z",
          current_pass: 2,
          total_passes: 2,
        }),
        NOW_MS,
      ),
    ).toEqual({ remainingSeconds: 30, progressValue: 15, progressMax: 45 });
    expect(
      pairingCountdown(
        makeGatewayPairingPayload({
          status: "running",
          started_at: null,
          expires_at_utc: "2026-12-22T20:00:30Z",
          total_passes: 2,
        }),
        NOW_MS,
      ),
    ).toEqual({ remainingSeconds: 30, progressValue: 15, progressMax: 45 });
    expect(
      pairingCountdown(
        makeGatewayPairingPayload({
          status: "running",
          started_at: null,
          expires_at_utc: "2026-12-22T19:59:00Z",
          total_passes: 0,
        }),
        NOW_MS,
      ),
    ).toEqual({ remainingSeconds: 0, progressValue: 45, progressMax: 45 });
    expect(
      pairingCountdown(
        makeGatewayPairingPayload({
          status: "running",
          started_at: null,
          expires_at_utc: "2026-12-22T20:01:00Z",
          total_passes: 1,
        }),
        NOW_MS,
      ),
    ).toEqual({ remainingSeconds: 60, progressValue: 0, progressMax: 60 });

    // Profile options filtered by series
    expect(pairingProfileOptions("m_wrg_ii").map((p) => p.value)).toEqual([
      "ii_plain",
      "ii_f",
      "ii_fc",
      "ii_fc_voc",
    ]);
    expect(pairingProfileOptions("m_wrg_s").map((p) => p.value)).toEqual([
      "s_plain",
      "s_f",
      "s_fc",
    ]);
    expect(pairingProfileOptions(null)).toHaveLength(7);

    // Gateway clock chip specs
    expect(gatewayClockChipSpec("synced")).toMatchObject({
      labelKey: "clock_synced",
      tone: "ok",
    });
    expect(gatewayClockChipSpec("no_ntp")).toMatchObject({
      labelKey: "clock_no_ntp",
      tone: "warn",
    });
    expect(gatewayClockChipSpec("tz_mismatch")).toMatchObject({
      labelKey: "clock_tz_mismatch",
      tone: "warn",
    });
    expect(gatewayClockChipSpec("clock_drift")).toMatchObject({
      labelKey: "clock_drift",
      tone: "warn",
    });
    expect(gatewayClockChipSpec("unknown")).toBeNull();
    expect(gatewayClockChipSpec(null)).toBeNull();

    // Hardware subtitle formatting
    expect(
      formatGatewayHardwareSubtitle(
        makeSystemHealthGateway({
          model_id: "BRDG-02EM23",
          sw_version: "65332",
          sw_build_date: "2023-10-18",
        }),
        "en",
      ),
    ).toBe("BRDG-02EM23 · FW 65332 (2023-10-18)");
    expect(
      formatGatewayHardwareSubtitle(
        makeSystemHealthGateway({
          model_id: "BRDG-02EM23",
          sw_version: "65332",
          sw_build_date: null,
        }),
        "de",
      ),
    ).toBe("BRDG-02EM23 · FW 65332");
    expect(
      formatGatewayHardwareSubtitle(
        makeSystemHealthGateway({
          model_id: null,
          sw_version: null,
          sw_build_date: "2023-10-18",
        }),
        "en",
      ),
    ).toBeNull();
  });

  it("classifies transport error kinds, suppresses cascade noise, and elevates non-admin overall health", () => {
    expect(isGatewayTransportErrorKind("serial_open")).toBe(true);
    expect(isGatewayTransportErrorKind("tcp_connect")).toBe(true);
    expect(isGatewayTransportErrorKind("gateway_timeout")).toBe(true);
    expect(isGatewayTransportErrorKind("unit_timeout")).toBe(false);
    expect(isGatewayTransportErrorKind("read_quarantined")).toBe(false);
    expect(isGatewayTransportErrorKind("modbus_error")).toBe(false);
    expect(isGatewayTransportErrorKind(null)).toBe(false);
    expect(isGatewayTransportErrorKind(undefined)).toBe(false);

    expect(transportErrorLabelKey("serial_open", "gateway")).toBe("err_serial_open");
    expect(transportErrorLabelKey("tcp_connect", "gateway")).toBe("err_tcp_connect");
    expect(transportErrorLabelKey("gateway_timeout", "gateway")).toBe("err_gateway_timeout");
    expect(transportErrorLabelKey("unit_timeout", "gateway")).toBe("err_unit_timeout");
    expect(transportErrorLabelKey("unit_timeout", "unit")).toBe("err_unit_timeout_single");
    expect(transportErrorLabelKey("read_quarantined", "unit")).toBe("err_read_quarantined");
    expect(transportErrorLabelKey("modbus_error", "unit")).toBe("err_modbus_error");
    expect(transportErrorLabelKey(null, "gateway")).toBeNull();

    // Non-admin with last_job_error_kind (but redacted last_job_error: null) still sees "attention".
    expect(
      overallSystemHealth(
        makePayload({
          gateway: makeSystemHealthGateway({
            connected: true,
            last_job_error: null,
            last_job_error_kind: "unit_timeout",
          }),
          units: [makeUnit()],
        }),
      ),
    ).toBe("attention");

    const offlineGw = makeSystemHealthGateway({
      connected: false,
      last_job_error: "Lost the Meltem gateway on /dev/ttyUSB0",
      last_job_error_kind: "serial_open",
    });
    const onlineGw = makeSystemHealthGateway({
      connected: true,
      last_job_error: "Timeout reading slave 3",
      last_job_error_kind: "unit_timeout",
    });

    // Unit callout suppression during gateway outage.
    expect(
      shouldSuppressUnitErrorCallout(
        makeUnit({ last_room_error_kind: "serial_open", last_room_error: "Other" }),
        offlineGw,
      ),
    ).toBe(true);
    expect(
      shouldSuppressUnitErrorCallout(
        makeUnit({ last_room_error_kind: "gateway_timeout", last_room_error: null }),
        offlineGw,
      ),
    ).toBe(true);
    expect(
      shouldSuppressUnitErrorCallout(
        makeUnit({
          last_room_error_kind: "modbus_error",
          last_room_error: "  Lost the Meltem gateway on /dev/ttyUSB0  ",
        }),
        offlineGw,
      ),
    ).toBe(true);
    expect(
      shouldSuppressUnitErrorCallout(
        makeUnit({
          last_room_error_kind: null,
          last_room_error: "Lost the Meltem gateway during poll",
        }),
        offlineGw,
      ),
    ).toBe(true);
    expect(
      shouldSuppressUnitErrorCallout(
        makeUnit({ last_room_error_kind: "modbus_error", last_room_error: "CRC mismatch" }),
        offlineGw,
      ),
    ).toBe(false);
    expect(
      shouldSuppressUnitErrorCallout(
        makeUnit({ last_room_error_kind: null, last_room_error: "   " }),
        offlineGw,
      ),
    ).toBe(false);
    // Recovered healthy unit suppresses historical gateway-level transport error kinds when gateway is connected.
    expect(
      shouldSuppressUnitErrorCallout(
        makeUnit({
          available: true,
          connectivity: true,
          last_room_error_kind: "serial_open",
          last_room_error: "x",
        }),
        onlineGw,
      ),
    ).toBe(true);
    // Healthy unit still surfaces unit-scoped errors, and unhealthy units keep gateway errors when gateway is connected.
    expect(
      shouldSuppressUnitErrorCallout(
        makeUnit({
          available: true,
          connectivity: true,
          last_room_error_kind: "unit_timeout",
          last_room_error: "x",
        }),
        onlineGw,
      ),
    ).toBe(false);
    expect(
      shouldSuppressUnitErrorCallout(
        makeUnit({
          available: false,
          connectivity: false,
          last_room_error_kind: "serial_open",
          last_room_error: "x",
        }),
        onlineGw,
      ),
    ).toBe(false);

    // Read-group error deduplication.
    const unitWithErr = makeUnit({ last_room_error: "No answer from unit 3" });
    expect(
      shouldShowReadGroupError(makeReadGroup({ last_error: "   " }), unitWithErr, onlineGw),
    ).toBe(false);
    expect(
      shouldShowReadGroupError(
        makeReadGroup({ last_error: "Unique group error" }),
        unitWithErr,
        offlineGw,
      ),
    ).toBe(false);
    expect(
      shouldShowReadGroupError(
        makeReadGroup({ last_error: "No answer from unit 3" }),
        unitWithErr,
        onlineGw,
      ),
    ).toBe(false);
    expect(
      shouldShowReadGroupError(
        makeReadGroup({ last_error: "Timeout reading slave 3" }),
        unitWithErr,
        onlineGw,
      ),
    ).toBe(false);
    // Offline unit suppresses per-group raw timeout errors even when gateway is connected and strings differ.
    const offlineUnit = makeUnit({
      available: false,
      connectivity: false,
      last_room_error: "No answer from slave 3 (41000)",
    });
    expect(
      shouldShowReadGroupError(
        makeReadGroup({ last_error: "No answer from slave 3 (41004)" }),
        offlineUnit,
        onlineGw,
      ),
    ).toBe(false);
    expect(
      shouldShowReadGroupError(
        makeReadGroup({ last_error: "Illegal data address" }),
        unitWithErr,
        onlineGw,
      ),
    ).toBe(true);
  });

  it("classifies startup initializing units and gateway health calmly without masking offline, fault, or stale states", () => {
    const initUnit = makeUnit({
      key: "slave_2",
      available: false,
      initializing: true,
      connectivity: null,
      data_health_stale: null,
    });
    const okUnit = makeUnit({ key: "slave_3", available: true, initializing: false });
    const offlineUnit = makeUnit({
      key: "slave_4",
      available: false,
      initializing: false,
      connectivity: false,
    });
    const disconnectedInitUnit = makeUnit({
      key: "slave_5",
      available: false,
      initializing: true,
      connectivity: false,
    });

    expect(unitHealthStatus(initUnit)).toBe("initializing");
    expect(unitHealthStatus(disconnectedInitUnit)).toBe("offline");
    expect(unitNeedsAttention(initUnit)).toBe(false);
    expect(unitUrgencyRank(initUnit)).toBe(4);
    expect(systemHealthBadgeTone("initializing")).toBe("info");

    // Suppresses per-group raw errors while a unit is initializing.
    expect(
      shouldShowReadGroupError(
        makeReadGroup({ last_error: "Initial timeout" }),
        initUnit,
        makeSystemHealthGateway({ connected: true, initializing: true }),
      ),
    ).toBe(false);

    // Overall health is "initializing" during calm startup warmup.
    expect(
      overallSystemHealth(
        makePayload({
          gateway: makeSystemHealthGateway({
            connected: true,
            initializing: true,
            configured_unit_count: 2,
            available_unit_count: 1,
            reported_device_count: null,
          }),
          units: [okUnit, initUnit],
        }),
      ),
    ).toBe("initializing");

    // Any genuinely offline, faulted, or stale unit escalates to "attention".
    expect(
      overallSystemHealth(
        makePayload({
          gateway: makeSystemHealthGateway({ connected: true, initializing: true }),
          units: [initUnit, offlineUnit],
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          gateway: makeSystemHealthGateway({ connected: true, initializing: true }),
          units: [makeUnit({ ...initUnit, device_fault: true })],
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          gateway: makeSystemHealthGateway({ connected: true, initializing: true }),
          units: [makeUnit({ ...initUnit, data_health_stale: true })],
        }),
      ),
    ).toBe("attention");

    // Gateway disconnect always takes priority over initializing.
    expect(
      overallSystemHealth(
        makePayload({
          gateway: makeSystemHealthGateway({ connected: false, initializing: true }),
          units: [initUnit],
        }),
      ),
    ).toBe("offline");

    // During calm startup without backoff, sub-backoff timeouts and early low success rate stay "initializing".
    expect(
      overallSystemHealth(
        makePayload({
          gateway: makeSystemHealthGateway({
            connected: true,
            initializing: true,
            backoff_seconds: null,
            consecutive_timeouts: 1,
            request_success_rate: 50,
            last_job_error: null,
            last_job_error_kind: null,
            reported_device_count: null,
          }),
          units: [okUnit, initUnit],
        }),
      ),
    ).toBe("initializing");

    // Escalates immediately to "attention" during startup for backoff, job errors, or count mismatch.
    expect(
      overallSystemHealth(
        makePayload({
          gateway: makeSystemHealthGateway({
            connected: true,
            initializing: true,
            backoff_seconds: 15,
            reported_device_count: null,
          }),
          units: [okUnit],
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          gateway: makeSystemHealthGateway({
            connected: true,
            initializing: true,
            last_job_error: "Modbus exception",
            reported_device_count: null,
          }),
          units: [okUnit],
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          gateway: makeSystemHealthGateway({
            connected: true,
            initializing: true,
            last_job_error_kind: "unit_timeout",
            reported_device_count: null,
          }),
          units: [okUnit],
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          gateway: makeSystemHealthGateway({
            connected: true,
            initializing: true,
            configured_unit_count: 2,
            reported_device_count: 3,
          }),
          units: [okUnit, initUnit],
        }),
      ),
    ).toBe("attention");

    // After startup finishes, consecutive_timeouts or low success rate escalate to "attention".
    expect(
      overallSystemHealth(
        makePayload({
          gateway: makeSystemHealthGateway({
            connected: true,
            initializing: false,
            consecutive_timeouts: 1,
            reported_device_count: null,
          }),
          units: [okUnit],
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          gateway: makeSystemHealthGateway({
            connected: true,
            initializing: false,
            request_success_rate: 50,
            reported_device_count: null,
          }),
          units: [okUnit],
        }),
      ),
    ).toBe("attention");

    // gatewayOffline prevents unitHealthStatus from returning "initializing".
    const staleConnInitUnit = makeUnit({
      key: "slave_6",
      available: false,
      initializing: true,
      connectivity: true,
    });
    expect(unitHealthStatus(initUnit, true)).toBe("unknown");
    expect(unitHealthStatus(staleConnInitUnit, true)).toBe("offline");
    expect(unitNeedsAttention(staleConnInitUnit, true)).toBe(true);
    expect(unitUrgencyRank(staleConnInitUnit, true)).toBe(0);
    expect(sortUnitsByUrgency([okUnit, staleConnInitUnit], true).map((u) => u.key)).toEqual([
      "slave_6",
      "slave_3",
    ]);
  });
});
