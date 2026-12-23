import { afterEach, describe, expect, it, vi } from "vitest";

import { MeltemHealthMaintenanceCard } from "../src/cards/maintenance/maintenance-card.ts";
import {
  classifyReadGroup,
  filterBarPercent,
  filterUrgency,
  formatAgeSeconds,
  formatEstimatedDueDate,
  formatRelativeAge,
  formatShortDate,
  formatWriteKeyLabel,
  maintenanceCardTone,
  overallSystemHealth,
  partitionReadGroups,
  readGroupLabel,
  successRateTone,
  summarizeFilters,
  transportLabelKey,
  unitHasFault,
  unitHealthStatus,
  writeStatusBadge,
} from "../src/cards/maintenance/maintenance-logic.ts";
import type {
  MaintenanceFilterItemPayload,
  MaintenanceOverviewPayload,
  MaintenanceUnitHealthPayload,
} from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import type { HomeAssistant } from "../src/types.ts";

defineElementOnce("mv-test-maintenance-card", MeltemHealthMaintenanceCard);

const NOW_ISO = "2026-12-22T20:00:00Z";
const NOW_MS = Date.parse(NOW_ISO);

function makeFilter(
  overrides: Partial<MaintenanceFilterItemPayload> = {},
): MaintenanceFilterItemPayload {
  return {
    unit_key: "slave_2",
    name: "Living Room",
    profile_label: "M-WRG-II (-FC)",
    available: true,
    filter_change_due: false,
    days_until_filter_change: 142,
    operating_hours: null,
    fan_motor_hours: null,
    filter_entity_id: "binary_sensor.living_filter_due",
    days_entity_id: "sensor.living_filter_days",
    operating_hours_entity_id: null,
    fan_motor_hours_entity_id: null,
    navigation_path: "room-slave-2",
    ...overrides,
  };
}

function makeUnit(
  overrides: Partial<MaintenanceUnitHealthPayload> = {},
): MaintenanceUnitHealthPayload {
  return {
    key: "slave_2",
    name: "Living Room",
    profile: "ii_fc",
    profile_label: "M-WRG-II (-FC)",
    slave: 2,
    device_id: "dev_2",
    device_url: "/config/devices/device/dev_2",
    navigation_path: "room-slave-2",
    available: true,
    connectivity: true,
    data_health_stale: false,
    last_successful_update: "2026-12-22T19:59:50Z",
    last_room_error: null,
    last_room_error_at: null,
    rf_signal_strength: null,
    rf_last_seen_age_seconds: null,
    rf_comm_status: null,
    error_status: false,
    device_fault: null,
    value_error_status: null,
    read_groups: [
      {
        group: "flow",
        stale: false,
        consecutive_failures: 0,
        last_successful_read: "2026-12-22T19:59:50Z",
        last_attempt: "2026-12-22T19:59:50Z",
        last_error: null,
      },
    ],
    recent_writes: [],
    entities: {
      connectivity: "binary_sensor.living_conn",
      data_health: "binary_sensor.living_health",
    },
    ...overrides,
  };
}

function makePayload(
  overrides: Partial<MaintenanceOverviewPayload> = {},
): MaintenanceOverviewPayload {
  return {
    found: true,
    language: "en",
    server_now_utc: NOW_ISO,
    entry_id: "e1",
    gateway: {
      connected: true,
      connection_type: "serial",
      configured_unit_count: 2,
      available_unit_count: 2,
      reported_device_count: 2,
      mean_response_time_ms: 42.3,
      request_success_rate: 99.4,
      request_sample_count: 120,
      last_answer_iso: "2026-12-22T19:59:48Z",
      consecutive_timeouts: 0,
      link_recycles: 0,
      backoff_seconds: null,
      last_job_error: null,
      uptime_days: null,
      rf_load_current_hour: null,
      rf_messages_current_hour: null,
      device_url: "/config/devices/device/dev_gw",
      entities: {
        gateway_connectivity: "binary_sensor.gw_conn",
        gateway_connected_devices: "sensor.gw_devices",
        gateway_response_time: "sensor.gw_resp",
        gateway_success_rate: "sensor.gw_rate",
        gateway_last_answer: "sensor.gw_last",
      },
    },
    filters: [
      makeFilter({
        unit_key: "slave_3",
        name: "Bathroom",
        filter_change_due: true,
        days_until_filter_change: 0,
        operating_hours: 1240,
        fan_motor_hours: 1180,
        operating_hours_entity_id: "sensor.bath_op",
        fan_motor_hours_entity_id: "sensor.bath_fan",
        navigation_path: "room-slave-3",
      }),
      makeFilter({
        unit_key: "slave_2",
        name: "Living Room",
        filter_change_due: false,
        days_until_filter_change: 142,
      }),
    ],
    units: [
      makeUnit(),
      makeUnit({
        key: "slave_3",
        name: "Bathroom",
        profile: "s_f",
        profile_label: "M-WRG-S (-F)",
        slave: 3,
        device_id: "dev_3",
        device_url: "/config/devices/device/dev_3",
        navigation_path: "room-slave-3",
        data_health_stale: true,
        last_room_error: "Read timeout on flow",
        rf_signal_strength: -54,
        rf_last_seen_age_seconds: 125,
        device_fault: true,
        read_groups: [
          {
            group: "flow",
            stale: true,
            consecutive_failures: 3,
            last_successful_read: "2026-12-22T19:55:00Z",
            last_attempt: "2026-12-22T19:59:55Z",
            last_error: "Modbus timeout",
          },
          {
            group: "hours",
            stale: null,
            consecutive_failures: 0,
            last_successful_read: null,
            last_attempt: null,
            last_error: null,
          },
        ],
        recent_writes: [
          {
            write_key: "airflow_levels",
            status: "confirmed",
            last_error: null,
            completed_at: "2026-12-22T19:58:00Z",
          },
          {
            write_key: "control_setting:humidity_starting_point",
            status: "failed",
            last_error: "Write refused",
            completed_at: "2026-12-22T19:57:00Z",
          },
        ],
      }),
    ],
    cumulative: {
      any_enabled: false,
      period_started_at: null,
      modbus_attempts_total: null,
      modbus_failures_total: null,
      link_recycles_total: null,
      failed_read_groups_total: null,
      write_issues_total: null,
      reset_button_entity_id: null,
      entities: {},
    },
    integration_url: "/config/integrations/integration/meltem_ventilation",
    repairs_url: "/config/repairs",
    ...overrides,
  };
}

describe("maintenance-logic pure helpers", () => {
  it("classifies overall health, filters, success rates, and unit health", () => {
    const healthy = makePayload({
      filters: [makeFilter({ days_until_filter_change: 90 })],
      units: [makeUnit()],
    });
    expect(overallSystemHealth(healthy)).toBe("healthy");
    expect(overallSystemHealth(makePayload({ gateway: null }))).toBe("waiting");
    expect(
      overallSystemHealth(
        makePayload({
          filters: [makeFilter({ days_until_filter_change: 90 })],
          units: [makeUnit()],
          gateway: { ...healthy.gateway!, connected: null },
        }),
      ),
    ).toBe("waiting");
    expect(
      overallSystemHealth(
        makePayload({
          filters: [makeFilter({ days_until_filter_change: 90 })],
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
          filters: [makeFilter({ filter_change_due: true })],
          units: [makeUnit()],
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          filters: [makeFilter()],
          units: [makeUnit({ error_status: true })],
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          filters: [makeFilter()],
          units: [makeUnit()],
          gateway: { ...healthy.gateway!, request_success_rate: 97.5 },
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          filters: [makeFilter()],
          units: [makeUnit()],
          gateway: { ...healthy.gateway!, backoff_seconds: 0 },
        }),
      ),
    ).toBe("healthy");
    expect(
      overallSystemHealth(
        makePayload({
          filters: [makeFilter()],
          units: [makeUnit()],
          gateway: { ...healthy.gateway!, consecutive_timeouts: 1 },
        }),
      ),
    ).toBe("attention");
    expect(
      overallSystemHealth(
        makePayload({
          filters: [makeFilter()],
          units: [makeUnit()],
          gateway: { ...healthy.gateway!, reported_device_count: 3 },
        }),
      ),
    ).toBe("attention");

    expect(filterUrgency(makeFilter({ filter_change_due: true }))).toBe("due");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 0 }))).toBe("due");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 15 }))).toBe("soon");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 90 }))).toBe("ok");
    expect(
      filterUrgency(
        makeFilter({ available: false, filter_change_due: null, days_until_filter_change: null }),
      ),
    ).toBe("unavailable");
    expect(
      filterUrgency(
        makeFilter({ available: true, filter_change_due: null, days_until_filter_change: null }),
      ),
    ).toBe("unknown");

    // Monotonic usage scale: 0% new (180d) -> 100% due (0d/due); null for unknown/unavailable.
    expect(filterBarPercent(makeFilter({ filter_change_due: true }))).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 0 }))).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 1 }))).toBe(99);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 15 }))).toBe(92);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 90 }))).toBe(50);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 142 }))).toBe(21);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 180 }))).toBe(0);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 240 }))).toBe(0);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: null }))).toBeNull();
    expect(
      filterBarPercent(makeFilter({ available: false, days_until_filter_change: null })),
    ).toBeNull();

    expect(summarizeFilters(makePayload().filters).due).toBe(1);
    expect(
      summarizeFilters([makeFilter({ days_until_filter_change: 22 }), makeFilter()]).soon,
    ).toBe(1);
    expect(
      summarizeFilters([
        makeFilter({ filter_change_due: true }),
        makeFilter({ days_until_filter_change: 20 }),
        makeFilter({ days_until_filter_change: 90 }),
        makeFilter({ available: false, days_until_filter_change: null }),
        makeFilter({ available: true, days_until_filter_change: null }),
      ]),
    ).toEqual({ due: 1, soon: 1, ok: 1, unavailable: 1, unknown: 1, total: 5 });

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

    // MT-7: classifyReadGroup & partitionReadGroups distinguish stale, retrying, unsupported, waiting, fresh.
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
    // MT-11: Humidity vs CO₂ setting labels are disambiguated in both EN and DE.
    expect(formatWriteKeyLabel("control_setting:humidity_starting_point", "en")).toBe(
      "Setting (Humidity starting point)",
    );
    expect(formatWriteKeyLabel("control_setting:co2_starting_point", "en")).toBe(
      "Setting (CO₂ starting point)",
    );
    expect(formatWriteKeyLabel("control_setting:humidity_min_level", "de")).toBe(
      "Einstellung (Feuchte-Min-Stufe)",
    );
    expect(formatWriteKeyLabel("control_setting:co2_max_level", "de")).toBe(
      "Einstellung (CO₂-Max-Stufe)",
    );
    expect(formatWriteKeyLabel("control_setting:unknown_key", "en")).toContain("unknown_key");
    expect(formatWriteKeyLabel("external_input:external_input_level", "de")).toContain(
      "Schaltstufe",
    );
    expect(formatWriteKeyLabel("external_input:custom", "de")).toContain("custom");
    expect(formatWriteKeyLabel("other_key", "en")).toBe("other_key");

    // MT-17: Card tone mapping matches overall health states.
    expect(maintenanceCardTone("offline")).toBe("red");
    expect(maintenanceCardTone("attention")).toBe("amber");
    expect(maintenanceCardTone("waiting")).toBe("blue");
    expect(maintenanceCardTone("healthy")).toBe("green");

    // MT-11 & MT-15: formatEstimatedDueDate handles invalid inputs, same-year, cross-year, and full locales.
    expect(formatEstimatedDueDate(null, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(0, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(-3, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(Number.NaN, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(10, Number.NaN, "en")).toBeNull();
    const sameYearEn = formatEstimatedDueDate(3, NOW_MS, "en-US");
    expect(sameYearEn).not.toBeNull();
    expect(sameYearEn).not.toContain("2026");
    const crossYearEn = formatEstimatedDueDate(20, NOW_MS, "en-US");
    expect(crossYearEn).toContain("2027");
    const crossYearDe = formatEstimatedDueDate(20, NOW_MS, "de-DE");
    expect(crossYearDe).toContain("2027");
    expect(formatEstimatedDueDate(3, NOW_MS, "en-GB")).not.toBeNull();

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
});

describe("MeltemHealthMaintenanceCard DOM & interactions", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.useRealTimers();
  });

  it("renders skeleton, error + retry, and calm empty states", async () => {
    expect(MeltemHealthMaintenanceCard.getStubConfig().type).toBe(
      "custom:meltem-health-maintenance-card",
    );
    expect(MeltemHealthMaintenanceCard.getConfigForm()).toBeDefined();

    let resolvePending!: (p: MaintenanceOverviewPayload) => void;
    const pendingCall = vi.fn(
      () =>
        new Promise<MaintenanceOverviewPayload>((res) => {
          resolvePending = res;
        }),
    );

    const card = document.createElement("mv-test-maintenance-card") as MeltemHealthMaintenanceCard;
    card.setConfig({ show_header: true, room_navigation_enabled: true });
    document.body.appendChild(card);
    expect(card.getCardSize()).toBe(6);
    expect(card.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    card.hass = {
      language: "en",
      callWS: pendingCall as unknown as HomeAssistant["callWS"],
    };
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("is-chrome-state")).toBe(
      true,
    );
    const skeleton = card.shadowRoot?.querySelector(".mv-skeleton");
    expect(skeleton?.getAttribute("aria-busy")).toBe("true");
    expect(skeleton?.getAttribute("aria-label")).toBe("Loading…");

    resolvePending(makePayload({ found: false, gateway: null, units: [], filters: [] }));
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("is-chrome-state")).toBe(
        true,
      );
      expect(card.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
    card.remove();

    // Error state -> Retry recovers cleanly.
    let fail = true;
    const retryCard = document.createElement(
      "mv-test-maintenance-card",
    ) as MeltemHealthMaintenanceCard;
    retryCard.setConfig({ show_header: false });
    document.body.appendChild(retryCard);
    retryCard.hass = {
      language: "en",
      callWS: vi.fn(async () => {
        if (fail) throw new Error("Gateway WS down");
        return makePayload();
      }) as unknown as HomeAssistant["callWS"],
    };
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
      expect(retryCard.shadowRoot?.querySelector(".hm-kpi-grid")).not.toBeNull();
      expect(retryCard.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
      expect(retryCard.shadowRoot?.querySelector("ha-card")?.classList.contains("tone-amber")).toBe(
        true,
      );
    });
    expect(retryCard.hass).toBeDefined();
    retryCard.remove();
  });

  it("renders gateway diagnostics, opt-in chips, filters, expandable unit health, and links", async () => {
    const payload = makePayload({
      language: "de",
      gateway: {
        ...makePayload().gateway!,
        connection_type: "rtu_over_tcp",
        reported_device_count: 3,
        uptime_days: 12.4,
        rf_load_current_hour: 0.45,
        rf_messages_current_hour: 42,
        backoff_seconds: 30,
        consecutive_timeouts: 2,
        last_job_error: "Timeout on slave 3",
        entities: {
          ...makePayload().gateway!.entities,
          gateway_uptime: "sensor.gw_uptime",
          gateway_rf_load_current_hour: "sensor.gw_rf_load",
          gateway_rf_messages_current_hour: "sensor.gw_rf_msgs",
        },
      },
    });

    const card = document.createElement("mv-test-maintenance-card") as MeltemHealthMaintenanceCard;
    card.setConfig({ show_header: true, room_navigation_enabled: true });
    document.body.appendChild(card);

    const moreInfos: string[] = [];
    card.addEventListener("hass-more-info", (ev) => {
      moreInfos.push((ev as CustomEvent<{ entityId: string }>).detail.entityId);
    });
    const navEvents: number[] = [];
    const onLoc = () => navEvents.push(1);
    window.addEventListener("location-changed", onLoc);

    card.hass = {
      language: "de",
      states: {
        "binary_sensor.gw_conn": { state: "on" },
        "binary_sensor.living_conn": { state: "on" },
        "binary_sensor.living_health": { state: "off" },
      },
      callWS: vi.fn(async () => payload) as unknown as HomeAssistant["callWS"],
    };

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".hm-title")?.textContent?.trim()).toBe(
        "Wartung & System",
      );
    });

    // Optional chips & callout render cleanly.
    const chips = Array.from(card.shadowRoot?.querySelectorAll(".hm-chip-row .mv-chip") ?? []);
    expect(chips.length).toBe(5);
    (chips[0] as HTMLButtonElement).click();
    (chips[1] as HTMLButtonElement).click();
    (chips[2] as HTMLButtonElement).click();
    expect(moreInfos).toEqual(["sensor.gw_rf_load", "sensor.gw_rf_msgs", "sensor.gw_uptime"]);
    expect(card.shadowRoot?.querySelector(".mv-alert-row.hm-callout")?.textContent).toContain(
      "Timeout on slave 3",
    );

    // Clicking gateway connectivity pill and KPI opens more-info.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-gateway-head-badges button")?.click();
    card.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-kpi-tile")?.click();
    expect(moreInfos).toContain("binary_sensor.gw_conn");
    expect(moreInfos).toContain("sensor.gw_devices");

    // Filter row: due badge opens more-info, hours links use DE integer grouping & open more-info, unit name navigates.
    card.shadowRoot
      ?.querySelector<HTMLButtonElement>('.hm-filter-status[data-urgency="due"]')
      ?.click();
    const hourLinks = card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".hm-meta-link") ?? [];
    expect(hourLinks.length).toBe(2);
    expect(hourLinks[0]?.textContent).toContain("1.240");
    expect(hourLinks[1]?.textContent).toContain("1.180");
    hourLinks[0]?.click();
    hourLinks[1]?.click();
    expect(moreInfos).toContain("sensor.bath_op");
    expect(moreInfos).toContain("sensor.bath_fan");

    card.shadowRoot?.querySelector<HTMLAnchorElement>(".hm-filter-name-btn")?.click();
    expect(navEvents.length).toBe(1);

    // Expand both units to verify read groups, writes, writes_none, and detail actions.
    const unitSummaries = card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".hm-unit-summary");
    expect(unitSummaries?.length).toBe(2);
    // MT-2: .hm-unit-summary must NOT override visible name/status text with aria-label.
    expect(unitSummaries?.[0]?.hasAttribute("aria-label")).toBe(false);
    expect(unitSummaries?.[1]?.hasAttribute("aria-label")).toBe(false);
    unitSummaries?.[0]?.click();
    unitSummaries?.[1]?.click();
    await card.updateComplete;

    expect(card.shadowRoot?.querySelectorAll(".hm-unit-details").length).toBe(2);
    expect(unitSummaries?.[0]?.getAttribute("aria-controls")).toBe("hm-unit-panel-slave_2");
    expect(card.shadowRoot?.querySelector("#hm-unit-panel-slave_2")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".hm-unit-details .hm-hint")?.textContent).toContain(
      "Keine aktuellen Befehlsrückmeldungen",
    );
    expect(card.shadowRoot?.querySelectorAll(".hm-write-row").length).toBe(2);
    expect(card.shadowRoot?.querySelector(".hm-write-err")?.textContent).toContain("Write refused");

    // Click Open room & Device page links + collapse first unit.
    const detailLinks =
      card.shadowRoot?.querySelectorAll<HTMLAnchorElement>(".hm-detail-actions a");
    expect(detailLinks?.length).toBeGreaterThanOrEqual(2);
    detailLinks?.[0]?.click();
    detailLinks?.[1]?.click();
    // Cmd-click should not hijack default navigation.
    const metaClick = new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true });
    card.shadowRoot
      ?.querySelector<HTMLAnchorElement>(".hm-links-footer a")
      ?.dispatchEvent(metaClick);
    expect(metaClick.defaultPrevented).toBe(false);
    // Normal footer clicks navigate.
    const footerLinks = card.shadowRoot?.querySelectorAll<HTMLAnchorElement>(".hm-links-footer a");
    footerLinks?.[0]?.click();
    footerLinks?.[1]?.click();
    footerLinks?.[2]?.click();
    expect(navEvents.length).toBeGreaterThanOrEqual(5);

    unitSummaries?.[0]?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".hm-unit-details").length).toBe(1);

    // Expand cumulative disclosure when disabled -> shows calm opt-in hint + gateway link.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-disclosure-btn")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".hm-disclosure-body .hm-hint")?.textContent).toContain(
      "standardmäßig deaktiviert",
    );
    card.shadowRoot?.querySelector<HTMLAnchorElement>(".hm-disclosure-body a")?.click();

    window.removeEventListener("location-changed", onLoc);
    card.remove();
  });

  it("displays enabled cumulative counters and confirms counter reset via button.press", async () => {
    let shouldFail = false;
    const callService = vi.fn(async () => {
      if (shouldFail) throw new Error("Reset failed");
    });

    const payload = makePayload({
      cumulative: {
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
      },
    });

    const card = document.createElement("mv-test-maintenance-card") as MeltemHealthMaintenanceCard;
    card.setConfig({ show_header: true, default_expand_diagnostics: true });
    document.body.appendChild(card);

    card.hass = {
      language: "en",
      callWS: vi.fn(async () => payload) as unknown as HomeAssistant["callWS"],
      callService: callService as unknown as HomeAssistant["callService"],
    };

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll(".hm-cum-grid .mv-kpi-tile").length).toBe(5);
    });
    // MT-11: Cumulative counters use locale-aware integer grouping.
    expect(card.shadowRoot?.querySelector(".hm-cum-grid .mv-kpi-val")?.textContent?.trim()).toBe(
      "4,520",
    );

    // Open confirm bar, cancel first, then reopen and confirm.
    const resetBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-reset-trigger");
    expect(resetBtn).not.toBeNull();
    resetBtn?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();

    // Cancel closes confirm bar without calling service.
    const cancelBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-confirm-cancel");
    cancelBtn?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(callService).not.toHaveBeenCalled();

    // Re-open and confirm -> calls button.press.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-reset-trigger")?.click();
    await card.updateComplete;
    card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-confirm-submit")?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "button",
        "press",
        {},
        { entity_id: "button.gw_reset" },
      );
      expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    });

    // Error path keeps confirm bar clean and emits toast.
    shouldFail = true;
    card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-reset-trigger")?.click();
    await card.updateComplete;
    card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-confirm-submit")?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(2);
    });
    card.remove();
  });

  it("handles offline gateway, non-clickable spans, unknown units, and 10s relative clock ticks", async () => {
    vi.useFakeTimers();
    const payload = makePayload({
      gateway: {
        ...makePayload().gateway!,
        connected: false,
        available_unit_count: 0,
        configured_unit_count: 2,
        mean_response_time_ms: null,
        request_success_rate: null,
        last_answer_iso: null,
        device_url: null,
        entities: {},
      },
      filters: [
        makeFilter({
          filter_change_due: null,
          days_until_filter_change: null,
          operating_hours: 100,
          fan_motor_hours: 90,
          filter_entity_id: null,
          days_entity_id: null,
          operating_hours_entity_id: null,
          fan_motor_hours_entity_id: null,
        }),
      ],
      units: [
        makeUnit({
          key: "slave_2",
          available: false,
          connectivity: false,
          device_url: null,
          rf_signal_strength: -65,
          rf_last_seen_age_seconds: null,
          read_groups: [],
        }),
        makeUnit({
          key: "slave_3",
          name: "Hall",
          available: false,
          connectivity: null,
          rf_signal_strength: null,
          rf_last_seen_age_seconds: 30,
        }),
      ],
    });

    const card = document.createElement("mv-test-maintenance-card") as MeltemHealthMaintenanceCard;
    card.setConfig({ show_header: true, room_navigation_enabled: true });
    document.body.appendChild(card);
    card.hass = {
      language: "en",
      callWS: vi.fn(async () => payload) as unknown as HomeAssistant["callWS"],
    };

    await vi.waitFor(() => {
      expect(
        card.shadowRoot?.querySelector(".mv-card-header .mv-chip.is-error")?.textContent,
      ).toContain("Gateway offline");
    });
    expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("tone-red")).toBe(true);
    expect(
      card.shadowRoot?.querySelector('.hm-filter-status[data-urgency="unknown"]')?.textContent,
    ).toContain("Unknown");
    expect(card.shadowRoot?.querySelector(".hm-filter-meta")?.textContent).toContain("Unit 100 h");
    expect(card.shadowRoot?.querySelector(".hm-filter-meta")?.textContent).toContain("Fan 90 h");

    // Advance 10s interval timer so relative clock tick branch runs cleanly.
    vi.advanceTimersByTime(10_500);
    await card.updateComplete;
    card.remove();
  });

  it("keeps gateway telemetry visible with 0 units and hides admin quick links when URLs are null", async () => {
    const card = document.createElement("mv-test-maintenance-card") as MeltemHealthMaintenanceCard;
    card.setConfig({ show_header: true, room_navigation_enabled: true });
    document.body.appendChild(card);
    card.hass = {
      language: "en",
      callWS: vi.fn(async () =>
        makePayload({
          units: [],
          filters: [],
          integration_url: null,
          repairs_url: null,
          gateway: {
            ...(makePayload().gateway as NonNullable<MaintenanceOverviewPayload["gateway"]>),
            configured_unit_count: 0,
            available_unit_count: 0,
            device_url: null,
          },
        }),
      ) as unknown as HomeAssistant["callWS"],
    };

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".hm-kpi-grid")).not.toBeNull();
    });
    expect(card.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".hm-links-footer")).toBeNull();
    card.remove();
  });

  it("supports overview/diagnostics section splits, estimated filter due dates, and collapsible healthy read groups", async () => {
    const manyGroups = [
      {
        group: "flow",
        stale: false,
        consecutive_failures: 0,
        last_successful_read: NOW_ISO,
        last_attempt: NOW_ISO,
        last_error: null,
      },
      {
        group: "flow_control",
        stale: false,
        consecutive_failures: 0,
        last_successful_read: NOW_ISO,
        last_attempt: NOW_ISO,
        last_error: null,
      },
      {
        group: "status",
        stale: false,
        consecutive_failures: 0,
        last_successful_read: NOW_ISO,
        last_attempt: NOW_ISO,
        last_error: null,
      },
      {
        group: "temperature",
        stale: false,
        consecutive_failures: 0,
        last_successful_read: NOW_ISO,
        last_attempt: NOW_ISO,
        last_error: null,
      },
      {
        group: "air_quality",
        stale: false,
        consecutive_failures: 0,
        last_successful_read: NOW_ISO,
        last_attempt: NOW_ISO,
        last_error: null,
      },
    ];
    const payload = makePayload({
      filters: [makeFilter({ filter_change_due: false, days_until_filter_change: 22 })],
      units: [makeUnit({ read_groups: manyGroups })],
    });

    // Overview section shows Gateway + Filters + Links (no Units/Cumulative)
    const ovCard = document.createElement(
      "mv-test-maintenance-card",
    ) as MeltemHealthMaintenanceCard;
    ovCard.setConfig({ show_header: true, sections: "overview" });
    expect(ovCard.getCardSize()).toBe(4);
    document.body.appendChild(ovCard);
    ovCard.hass = {
      language: "en",
      callWS: vi.fn(async () => payload) as unknown as HomeAssistant["callWS"],
    };
    await vi.waitFor(() => {
      expect(ovCard.shadowRoot?.querySelector(".hm-title")?.textContent?.trim()).toBe(
        "Gateway & Filters",
      );
    });
    expect(ovCard.shadowRoot?.querySelector(".hm-filter-status")?.textContent).toContain("~");
    expect(ovCard.shadowRoot?.querySelector(".hm-unit-summary")).toBeNull();
    ovCard.remove();

    // Diagnostics section shows Units + Cumulative (no Gateway/Filters) & collapses > 4 healthy read groups
    const diagCard = document.createElement(
      "mv-test-maintenance-card",
    ) as MeltemHealthMaintenanceCard;
    diagCard.setConfig({ show_header: true, sections: "diagnostics" });
    expect(diagCard.getCardSize()).toBe(4);
    document.body.appendChild(diagCard);
    diagCard.hass = {
      language: "en",
      callWS: vi.fn(async () => payload) as unknown as HomeAssistant["callWS"],
    };
    await vi.waitFor(() => {
      expect(diagCard.shadowRoot?.querySelector(".hm-title")?.textContent?.trim()).toBe(
        "Units & Diagnostics",
      );
    });
    expect(diagCard.shadowRoot?.querySelector(".hm-kpi-grid")).toBeNull();
    // MT-17: Do not emit an empty overview wrapper in diagnostics-only mode.
    expect(diagCard.shadowRoot?.querySelector(".hm-col-overview")).toBeNull();
    diagCard.shadowRoot?.querySelector<HTMLButtonElement>(".hm-unit-summary")?.click();
    await diagCard.updateComplete;
    // Healthy groups collapsed by default with 1-line summary + Show all 5 groups toggle
    expect(diagCard.shadowRoot?.querySelectorAll(".hm-group-row").length).toBe(0);
    const toggleBtn = diagCard.shadowRoot?.querySelector<HTMLButtonElement>(".hm-groups-toggle");
    expect(toggleBtn?.textContent).toContain("Show all 5 groups");
    toggleBtn?.click();
    await diagCard.updateComplete;
    expect(diagCard.shadowRoot?.querySelectorAll(".hm-group-row").length).toBe(5);
    expect(toggleBtn?.textContent).toContain("Hide healthy groups");
    // Collapse back hides healthy groups cleanly.
    toggleBtn?.click();
    await diagCard.updateComplete;
    expect(diagCard.shadowRoot?.querySelectorAll(".hm-group-row").length).toBe(0);
    diagCard.remove();
  });

  it("handles AP-9a error_status, waiting/unavailable health, monotonic bars, retrying/unsupported groups, and drill-downs", async () => {
    const payload = makePayload({
      gateway: {
        ...makePayload().gateway!,
        connected: null,
        available_unit_count: 1,
        configured_unit_count: 2,
        request_success_rate: 99,
        uptime_days: 5.0,
        rf_load_current_hour: 0.25,
        rf_messages_current_hour: 10,
        entities: {
          gateway_connectivity: "binary_sensor.gw_conn",
        },
      },
      filters: [
        makeFilter({
          unit_key: "slave_2",
          name: "Living Room",
          available: false,
          filter_change_due: null,
          days_until_filter_change: null,
          filter_entity_id: null,
          days_entity_id: null,
          operating_hours_entity_id: null,
          fan_motor_hours_entity_id: null,
        }),
        makeFilter({
          unit_key: "slave_3",
          name: "Bedroom",
          available: true,
          filter_change_due: null,
          days_until_filter_change: null,
          filter_entity_id: "binary_sensor.bed_filter",
          days_entity_id: "sensor.bed_days",
        }),
      ],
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

    const card = document.createElement("mv-test-maintenance-card") as MeltemHealthMaintenanceCard;
    // MT-14: setConfig tolerates undefined/null cleanly.
    card.setConfig(undefined as unknown as Record<string, unknown>);
    document.body.appendChild(card);

    const moreInfos: string[] = [];
    card.addEventListener("hass-more-info", (ev) => {
      moreInfos.push((ev as CustomEvent<{ entityId: string }>).detail.entityId);
    });

    card.hass = {
      language: "en",
      callWS: vi.fn(async () => payload) as unknown as HomeAssistant["callWS"],
    };

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".hm-kpi-grid")).not.toBeNull();
    });

    // MT-16: Gateway optional chips without entity IDs render as <span>, never dead <button>.
    const gwChips = Array.from(
      card.shadowRoot?.querySelectorAll(".hm-section:first-of-type .hm-chip-row .mv-chip") ?? [],
    );
    expect(gwChips.length).toBe(3);
    expect(gwChips.every((el) => el.tagName === "SPAN")).toBe(true);

    // MT-3: KPI tiles keep .mv-kpi-val primary text (no warn/error text class) and use dot + tile border class.
    const unitsKpi = card.shadowRoot?.querySelector(".hm-kpi-grid .mv-kpi-tile");
    expect(unitsKpi?.classList.contains("is-warn")).toBe(true);
    expect(unitsKpi?.querySelector(".hm-kpi-dot.warn")).not.toBeNull();
    expect(unitsKpi?.querySelector(".mv-kpi-val")?.className).toBe("mv-kpi-val");

    // MT-5 & MT-4: Filter section does NOT show green "All OK" when unavailable/unknown; progressbar omits aria-valuenow.
    const filterHeaderBadge = card.shadowRoot?.querySelectorAll(
      ".hm-section-head .mv-chip.is-compact",
    )[0];
    expect(filterHeaderBadge?.textContent?.trim()).toBe("Waiting");
    expect(filterHeaderBadge?.classList.contains("is-ok")).toBe(false);
    const filterStatuses = Array.from(
      card.shadowRoot?.querySelectorAll(".hm-filter-status") ?? [],
    ).map((el) => el.textContent?.trim());
    expect(filterStatuses).toEqual(["Unavailable", "Unknown"]);
    const bars = Array.from(card.shadowRoot?.querySelectorAll(".hm-bar-track") ?? []);
    expect(bars[0]?.hasAttribute("aria-valuenow")).toBe(false);
    expect(bars[1]?.hasAttribute("aria-valuenow")).toBe(false);

    // SH-6 / MT-16: Standalone filter row without room_navigation_enabled uses static text when no entity, or more-info button when entity exists.
    expect(card.shadowRoot?.querySelector(".hm-filter-name-static")?.textContent).toContain(
      "Living Room",
    );
    const bedroomBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(
      "button.hm-filter-name-btn",
    );
    expect(bedroomBtn).not.toBeNull();
    bedroomBtn?.click();
    expect(moreInfos).toContain("sensor.bed_days");

    // MT-1 & MT-5: Faulted unit with fresh data_health shows Fault (NOT Stale) and has no duplicate Fault badge.
    const unitSummary = card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-unit-summary");
    const unitBadges = Array.from(unitSummary?.querySelectorAll(".mv-chip.is-compact") ?? []).map(
      (b) => b.textContent?.trim(),
    );
    expect(unitBadges).toEqual(["Fault"]);

    // Expand unit to verify MT-8 drill-downs for all 9 unit.entities + MT-7 Retrying & Unsupported read groups.
    unitSummary?.click();
    await card.updateComplete;
    const unitChipBtns = Array.from(
      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(
        ".hm-unit-details .hm-chip-row button",
      ) ?? [],
    );
    expect(unitChipBtns.length).toBe(9);
    for (const btn of unitChipBtns) btn.click();
    expect(moreInfos).toEqual(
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

    // MT-7: Retrying group is highlighted (.is-warn) with "Retrying" badge; unsupported optional group is NOT an issue ("Unsupported").
    const groupRows = Array.from(card.shadowRoot?.querySelectorAll(".hm-group-row") ?? []);
    expect(groupRows.length).toBe(2);
    expect(groupRows[0]?.classList.contains("is-warn")).toBe(true);
    expect(groupRows[0]?.textContent).toContain("Retrying");
    expect(groupRows[0]?.textContent).toContain("2 failed");
    expect(groupRows[1]?.classList.contains("is-warn")).toBe(false);
    expect(groupRows[1]?.textContent).toContain("Unsupported");
    const rgSummary = card.shadowRoot?.querySelector(".hm-groups-head-right .mv-chip.is-compact");
    expect(rgSummary?.textContent).toContain("1 issue(s)");

    // SH-6: Standalone unit details renders "Open details" more-info fallback instead of broken relative room link.
    const openDetailsBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(
      ".hm-detail-actions button.mv-btn-secondary",
    );
    expect(openDetailsBtn?.textContent).toContain("Open details");
    openDetailsBtn?.click();
    expect(moreInfos[moreInfos.length - 1]).toBe("binary_sensor.living_conn");

    card.remove();
  });

  it("supports reset confirm Escape/focus, fallback _watchKey + post-reset refresh, and post-load WS error banner", async () => {
    let wsCalls = 0;
    let shouldFailWs = false;
    const callWS = vi.fn(async () => {
      wsCalls += 1;
      if (shouldFailWs) throw new Error("Refresh timeout");
      return makePayload({
        filters: [
          makeFilter({
            operating_hours: 100,
            fan_motor_hours: 90,
            operating_hours_entity_id: "sensor.living_op",
            fan_motor_hours_entity_id: "sensor.living_fan",
          }),
        ],
        units: [
          makeUnit({
            entities: {
              connectivity: "binary_sensor.living_conn",
              data_health: "binary_sensor.living_health",
              error_status: "binary_sensor.living_error",
              rf_signal_strength: "sensor.living_rssi",
            },
          }),
        ],
        cumulative: {
          any_enabled: true,
          period_started_at: NOW_ISO,
          modbus_attempts_total: 42,
          modbus_failures_total: 0,
          link_recycles_total: 0,
          failed_read_groups_total: 0,
          write_issues_total: 0,
          reset_button_entity_id: "button.gw_reset",
          entities: { gateway_modbus_attempts_total: "sensor.gw_attempts" },
        },
      });
    });
    const callService = vi.fn(async () => {});

    const card = document.createElement("mv-test-maintenance-card") as MeltemHealthMaintenanceCard;
    card.setConfig({ show_header: true, default_expand_diagnostics: true });
    document.body.appendChild(card);

    card.hass = {
      language: "en",
      states: {
        "sensor.living_op": { state: "100" },
        "sensor.living_fan": { state: "90" },
        "binary_sensor.living_error": { state: "off" },
        "sensor.living_rssi": { state: "-55" },
      },
      callWS: callWS as unknown as HomeAssistant["callWS"],
      callService: callService as unknown as HomeAssistant["callService"],
    };

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".hm-reset-trigger")).not.toBeNull();
    });
    expect(wsCalls).toBe(1);

    // MT-10: Opening confirm bar uses role="region" (role="status" on prompt only) and Escape dismisses & restores focus.
    const resetTrigger = card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-reset-trigger");
    resetTrigger?.click();
    await card.updateComplete;
    const confirmBar = card.shadowRoot?.querySelector<HTMLElement>(".mv-confirm-bar");
    expect(confirmBar?.getAttribute("role")).toBe("region");
    expect(confirmBar?.querySelector("span")?.getAttribute("role")).toBe("status");
    confirmBar?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(card.shadowRoot?.activeElement?.classList.contains("hm-reset-trigger")).toBe(true);

    // MT-14: Confirm reset triggers fallback refresh in callWS-only mode.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-reset-trigger")?.click();
    await card.updateComplete;
    card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-confirm-submit")?.click();
    await vi.waitFor(() => {
      expect(wsCalls).toBe(2);
    });

    // MT-14: Changing a watched unit entity (error_status) triggers fallback refresh; SH-5 renders post-load error banner.
    shouldFailWs = true;
    card.hass = {
      ...card.hass,
      states: {
        "sensor.living_op": { state: "100" },
        "sensor.living_fan": { state: "90" },
        "binary_sensor.living_error": { state: "on" },
        "sensor.living_rssi": { state: "-55" },
      },
    };
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".hm-post-error .mv-error-box")?.textContent).toContain(
        "Refresh timeout",
      );
    });
    // Loaded card content remains visible below the post-load error banner, and Retry recovers.
    expect(card.shadowRoot?.querySelector(".hm-kpi-grid")).not.toBeNull();
    shouldFailWs = false;
    card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-post-error .mv-retry-btn")?.click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".hm-post-error")).toBeNull();
    });

    card.remove();
  });

  it("renders waiting header pill, partial OK filters, and unavailable filter summary accurately", async () => {
    const card = document.createElement("mv-test-maintenance-card") as MeltemHealthMaintenanceCard;
    card.setConfig({ show_header: true });
    document.body.appendChild(card);

    card.hass = {
      language: "en",
      callWS: vi.fn(async () =>
        makePayload({
          gateway: { ...makePayload().gateway!, connected: null },
          filters: [
            makeFilter({ days_until_filter_change: 120 }),
            makeFilter({
              unit_key: "slave_3",
              name: "Bath",
              available: true,
              days_until_filter_change: null,
            }),
          ],
          units: [makeUnit()],
        }),
      ) as unknown as HomeAssistant["callWS"],
    };
    await vi.waitFor(() => {
      expect(
        card.shadowRoot?.querySelector(".mv-card-header .mv-chip.is-info")?.textContent,
      ).toContain("Waiting for data");
    });
    expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("tone-blue")).toBe(true);
    const badge = card.shadowRoot?.querySelectorAll(".hm-section-head .mv-chip.is-compact")[0];
    expect(badge?.textContent?.trim()).toBe("1/2 OK");
    expect(badge?.classList.contains("is-ok")).toBe(false);
    card.remove();
  });

  it("handles subscribeMessage push updates, gated 10s timer, and visibilitychange refresh", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW_MS);

    const pushCallbacks: Array<(msg: MaintenanceOverviewPayload) => void> = [];
    const unsub = vi.fn();
    const subscribeMessage = vi.fn(async (cb: (msg: MaintenanceOverviewPayload) => void) => {
      pushCallbacks.push(cb);
      cb(
        makePayload({
          units: [
            makeUnit({
              last_successful_update: "2026-12-22T19:59:55Z",
            }),
          ],
          filters: [makeFilter({ days_until_filter_change: 90 })],
        }),
      );
      return unsub;
    });
    const callWS = vi.fn(async () => makePayload());

    const card = document.createElement("mv-test-maintenance-card") as MeltemHealthMaintenanceCard;
    card.setConfig({ show_header: true, sections: "diagnostics" });
    document.body.appendChild(card);

    card.hass = {
      language: "en",
      callWS: callWS as unknown as HomeAssistant["callWS"],
      connection: {
        subscribeMessage: subscribeMessage as unknown as NonNullable<
          HomeAssistant["connection"]
        >["subscribeMessage"],
      },
    };
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".hm-unit-summary")).not.toBeNull();
    });
    expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("tone-green")).toBe(true);

    // MT-13: In diagnostics mode with all units collapsed, 10s clock ticks do NOT trigger extra renders.
    const updateSpy = vi.spyOn(card, "requestUpdate");
    vi.advanceTimersByTime(25_000);
    await card.updateComplete;
    expect(updateSpy).not.toHaveBeenCalled();

    // Expanding a unit makes relative timestamps visible and immediately refreshes _nowMs.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-unit-summary")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".hm-unit-details")?.textContent).toContain("30 s ago");

    // Now 10s interval ticks update relative timestamps cleanly.
    vi.advanceTimersByTime(10_000);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".hm-unit-details")?.textContent).toContain("40 s ago");

    // Returning from hidden tab triggers immediate visibilitychange timestamp refresh.
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    vi.advanceTimersByTime(25_000);
    await card.updateComplete;
    // Still 40 s ago while hidden.
    expect(card.shadowRoot?.querySelector(".hm-unit-details")?.textContent).toContain("40 s ago");

    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".hm-unit-details")?.textContent).toContain("1 min ago");

    // Push update via subscribeMessage refreshes card state without callWS.
    expect(callWS).not.toHaveBeenCalled();
    pushCallbacks[0]?.(
      makePayload({
        gateway: { ...makePayload().gateway!, connected: false },
        units: [makeUnit({ connectivity: false, available: false })],
      }),
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("tone-red")).toBe(true);
    });

    card.remove();
    expect(unsub).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
  });

  it("guards pending reset against double-click/Escape, resets confirm on collapse, honors disclosure user toggle, and covers edge payloads", async () => {
    let resolveService!: () => void;
    const callService = vi.fn(
      () =>
        new Promise<void>((res) => {
          resolveService = res;
        }),
    );

    const mixedGroups = [
      {
        group: "flow",
        stale: true,
        consecutive_failures: 2,
        last_successful_read: NOW_ISO,
        last_attempt: NOW_ISO,
        last_error: "Timeout",
      },
      {
        group: "hours",
        stale: null,
        consecutive_failures: 0,
        last_successful_read: null,
        last_attempt: null,
        last_error: null,
      },
      {
        group: "temperature",
        stale: false,
        consecutive_failures: 0,
        last_successful_read: NOW_ISO,
        last_attempt: NOW_ISO,
        last_error: null,
      },
      {
        group: "status",
        stale: false,
        consecutive_failures: 0,
        last_successful_read: NOW_ISO,
        last_attempt: NOW_ISO,
        last_error: null,
      },
      {
        group: "filter",
        stale: false,
        consecutive_failures: 0,
        last_successful_read: NOW_ISO,
        last_attempt: NOW_ISO,
        last_error: null,
      },
    ];

    let payload = makePayload({
      language: "de",
      units: [makeUnit({ read_groups: mixedGroups })],
      cumulative: {
        any_enabled: true,
        period_started_at: null,
        modbus_attempts_total: null,
        modbus_failures_total: null,
        link_recycles_total: null,
        failed_read_groups_total: null,
        write_issues_total: null,
        reset_button_entity_id: "button.gw_reset",
        entities: { gateway_reset_diagnostics: "button.gw_reset" },
      },
    });

    const card = document.createElement("mv-test-maintenance-card") as MeltemHealthMaintenanceCard;
    card.setConfig({ show_header: true, default_expand_diagnostics: true });
    document.body.appendChild(card);

    card.hass = {
      language: "de",
      callWS: vi.fn(async () => payload) as unknown as HomeAssistant["callWS"],
      callService: callService as unknown as HomeAssistant["callService"],
    };

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".hm-disclosure-body")).not.toBeNull();
    });

    // MT-17: any_enabled=true with 0 numeric tiles renders calm explanatory hint.
    expect(card.shadowRoot?.querySelector(".hm-disclosure-body .hm-hint")?.textContent).toContain(
      "keine kumulativen Zählersensoren",
    );

    // MT-15: Pending reset disables confirm buttons, ignores double-click & Escape until settled.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-reset-trigger")?.click();
    await card.updateComplete;
    const submitBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-confirm-submit");
    const cancelBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-confirm-cancel");
    submitBtn?.click();
    await card.updateComplete;
    expect(submitBtn?.disabled).toBe(true);
    expect(cancelBtn?.disabled).toBe(true);
    submitBtn?.click();
    expect(callService).toHaveBeenCalledTimes(1);
    card.shadowRoot
      ?.querySelector<HTMLElement>(".mv-confirm-bar")
      ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();

    resolveService();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    });

    // Closing cumulative disclosure resets open confirm bar and records user toggle.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-reset-trigger")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();
    card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-disclosure-btn")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".hm-disclosure-body")).toBeNull();

    // Unrelated setConfig keeps user-collapsed state; changing default_expand_diagnostics overrides it.
    card.setConfig({ show_header: false, default_expand_diagnostics: true });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".hm-disclosure-body")).toBeNull();

    card.setConfig({ show_header: true, default_expand_diagnostics: false });
    await card.updateComplete;
    card.setConfig({ show_header: true, default_expand_diagnostics: true });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".hm-disclosure-body")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();

    // Mixed issue + waiting + healthy read groups (> 4): shows issue & waiting first, hides healthy until toggled, uses updated DE copy.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-unit-summary")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".hm-group-row").length).toBe(2);
    const rgToggle = card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-groups-toggle");
    rgToggle?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".hm-group-row").length).toBe(5);
    expect(rgToggle?.textContent).toContain("Aktuelle Gruppen ausblenden");
    rgToggle?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".hm-group-row").length).toBe(2);

    // Non-admin payload (reset_button_entity_id: null) hides reset button cleanly.
    payload = makePayload({
      cumulative: {
        ...payload.cumulative,
        reset_button_entity_id: null,
      },
    });
    card.setConfig({ show_header: true, default_expand_diagnostics: true, language: "en" });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".hm-reset-trigger")).toBeNull();
    });
    card.remove();
  });
});
