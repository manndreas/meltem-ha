import { afterEach, describe, expect, it, vi } from "vitest";

import { MeltemHealthMaintenanceCard } from "../src/cards/maintenance/maintenance-card.ts";
import {
  countDueFilters,
  countSoonFilters,
  filterBarPercent,
  filterUrgency,
  formatAgeSeconds,
  formatRelativeAge,
  formatShortDate,
  formatWriteKeyLabel,
  overallSystemHealth,
  readGroupLabel,
  successRateTone,
  transportLabelKey,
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
    expect(overallSystemHealth(makePayload({ gateway: null }))).toBe("healthy");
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
          units: [makeUnit()],
          gateway: { ...healthy.gateway!, request_success_rate: 91 },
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
      filterUrgency(makeFilter({ filter_change_due: null, days_until_filter_change: null })),
    ).toBe("unknown");

    expect(filterBarPercent(makeFilter({ filter_change_due: true }))).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: null }))).toBe(0);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 90 }))).toBe(50);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 1 }))).toBe(4);
    expect(countDueFilters(makePayload().filters)).toBe(1);
    expect(countSoonFilters([makeFilter({ days_until_filter_change: 22 }), makeFilter()])).toBe(1);

    expect(successRateTone(null)).toBe("muted");
    expect(successRateTone(99)).toBe("ok");
    expect(successRateTone(94)).toBe("warn");
    expect(successRateTone(80)).toBe("error");

    expect(unitHealthStatus(makeUnit({ connectivity: false }))).toBe("offline");
    expect(unitHealthStatus(makeUnit({ available: false, connectivity: null }))).toBe("unknown");
    expect(unitHealthStatus(makeUnit({ available: false, connectivity: true }))).toBe("offline");
    expect(unitHealthStatus(makeUnit({ data_health_stale: true }))).toBe("stale");
    expect(unitHealthStatus(makeUnit({ device_fault: true }))).toBe("stale");
    expect(unitHealthStatus(makeUnit({ value_error_status: true }))).toBe("stale");
    expect(unitHealthStatus(makeUnit({ rf_comm_status: true }))).toBe("stale");
    expect(unitHealthStatus(makeUnit())).toBe("ok");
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
    expect(formatWriteKeyLabel("control_setting:humidity_starting_point", "en")).toContain(
      "Starting point",
    );
    expect(formatWriteKeyLabel("control_setting:unknown_key", "en")).toContain("unknown_key");
    expect(formatWriteKeyLabel("external_input:external_input_level", "de")).toContain(
      "Schaltstufe",
    );
    expect(formatWriteKeyLabel("external_input:custom", "de")).toContain("custom");
    expect(formatWriteKeyLabel("other_key", "en")).toBe("other_key");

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
    expect(formatRelativeAge("2026-12-22T19:55:00Z", NOW_MS, "de")).toBe("vor 5 Min.");
    expect(formatRelativeAge("2026-12-22T17:00:00Z", NOW_MS, "en")).toBe("3 h ago");
    expect(formatRelativeAge("2026-12-20T20:00:00Z", NOW_MS, "de")).toBe("vor 2 T.");

    expect(formatAgeSeconds(null, "en")).toBe("—");
    expect(formatAgeSeconds(-5, "en")).toBe("—");
    expect(formatAgeSeconds(15, "en")).toBe("15 s");
    expect(formatAgeSeconds(180, "en")).toBe("3 min");
    expect(formatAgeSeconds(180, "de")).toBe("3 Min.");
    expect(formatAgeSeconds(7200, "en")).toBe("2 h");
    expect(formatAgeSeconds(7200, "de")).toBe("2 Std.");
    expect(formatAgeSeconds(172_800, "en")).toBe("2 d");
    expect(formatAgeSeconds(172_800, "de")).toBe("2 T.");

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
    card.setConfig({ show_header: true });
    document.body.appendChild(card);
    expect(card.getCardSize()).toBe(6);
    expect(card.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    card.hass = {
      language: "en",
      callWS: pendingCall as unknown as HomeAssistant["callWS"],
    };
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector("ha-card")?.getAttribute("aria-busy")).toBe("true");

    resolvePending(makePayload({ found: false, gateway: null, units: [], filters: [] }));
    await vi.waitFor(() => {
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
      expect(retryCard.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Gateway WS down",
      );
    });
    fail = false;
    retryCard.shadowRoot?.querySelector<HTMLButtonElement>(".mv-error-box .hm-btn")?.click();
    await vi.waitFor(() => {
      expect(retryCard.shadowRoot?.querySelector(".hm-kpi-grid")).not.toBeNull();
      expect(retryCard.shadowRoot?.querySelector(".hm-header")).toBeNull();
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
    card.setConfig({ show_header: true });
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
      expect(card.shadowRoot?.querySelector(".hm-title")?.textContent).toBe("Wartung & System");
    });

    // Optional chips & callout render cleanly.
    const chips = Array.from(card.shadowRoot?.querySelectorAll(".hm-chip") ?? []);
    expect(chips.length).toBe(5);
    (chips[0] as HTMLButtonElement).click();
    (chips[1] as HTMLButtonElement).click();
    (chips[2] as HTMLButtonElement).click();
    expect(moreInfos).toEqual(["sensor.gw_rf_load", "sensor.gw_rf_msgs", "sensor.gw_uptime"]);
    expect(card.shadowRoot?.querySelector(".hm-callout")?.textContent).toContain(
      "Timeout on slave 3",
    );

    // Clicking gateway connectivity pill and KPI opens more-info.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-gateway-head-badges button")?.click();
    card.shadowRoot?.querySelector<HTMLButtonElement>("button.hm-kpi")?.click();
    expect(moreInfos).toContain("binary_sensor.gw_conn");
    expect(moreInfos).toContain("sensor.gw_devices");

    // Filter row: due badge opens more-info, hours links open more-info, unit name navigates.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-filter-status.due")?.click();
    const hourLinks = card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".hm-meta-link") ?? [];
    expect(hourLinks.length).toBe(2);
    hourLinks[0]?.click();
    hourLinks[1]?.click();
    expect(moreInfos).toContain("sensor.bath_op");
    expect(moreInfos).toContain("sensor.bath_fan");

    card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-filter-name-btn")?.click();
    expect(navEvents.length).toBe(1);

    // Expand both units to verify read groups, writes, writes_none, and detail actions.
    const unitSummaries = card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".hm-unit-summary");
    expect(unitSummaries?.length).toBe(2);
    unitSummaries?.[0]?.click();
    unitSummaries?.[1]?.click();
    await card.updateComplete;

    expect(card.shadowRoot?.querySelectorAll(".hm-unit-details").length).toBe(2);
    expect(card.shadowRoot?.querySelector(".hm-unit-details .hm-hint")?.textContent).toContain(
      "Keine aktuellen Befehlsrückmeldungen",
    );
    expect(card.shadowRoot?.querySelectorAll(".hm-write-row").length).toBe(2);
    expect(card.shadowRoot?.querySelector(".hm-write-err")?.textContent).toContain("Write refused");

    // Click Open room & Device page + collapse first unit.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-detail-actions button")?.click();
    card.shadowRoot?.querySelector<HTMLAnchorElement>(".hm-detail-actions a")?.click();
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
      expect(card.shadowRoot?.querySelectorAll(".hm-cum-grid .hm-kpi").length).toBe(5);
    });

    // Open confirm bar, cancel first, then reopen and confirm.
    const resetBtn = Array.from(
      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".hm-disclosure-body .hm-btn") ?? [],
    ).find((b) => b.textContent?.includes("Reset counters"));
    expect(resetBtn).toBeDefined();
    resetBtn?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".hm-confirm-bar")).not.toBeNull();

    // Cancel closes confirm bar without calling service.
    const cancelBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(
      ".hm-confirm-actions .hm-btn:not(.danger)",
    );
    cancelBtn?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".hm-confirm-bar")).toBeNull();
    expect(callService).not.toHaveBeenCalled();

    // Re-open and confirm -> calls button.press.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-disclosure-body .hm-btn")?.click();
    await card.updateComplete;
    card.shadowRoot
      ?.querySelector<HTMLButtonElement>(".hm-confirm-actions .hm-btn.danger")
      ?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "button",
        "press",
        {},
        { entity_id: "button.gw_reset" },
      );
      expect(card.shadowRoot?.querySelector(".hm-confirm-bar")).toBeNull();
    });

    // Error path keeps confirm bar clean and emits toast.
    shouldFail = true;
    card.shadowRoot?.querySelector<HTMLButtonElement>(".hm-disclosure-body .hm-btn")?.click();
    await card.updateComplete;
    card.shadowRoot
      ?.querySelector<HTMLButtonElement>(".hm-confirm-actions .hm-btn.danger")
      ?.click();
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
    card.setConfig({ show_header: true });
    document.body.appendChild(card);
    card.hass = {
      language: "en",
      callWS: vi.fn(async () => payload) as unknown as HomeAssistant["callWS"],
    };

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".hm-status-pill.error")?.textContent).toContain(
        "Gateway offline",
      );
    });
    expect(card.shadowRoot?.querySelector(".hm-filter-status.unknown")?.textContent).toContain(
      "Unknown",
    );
    expect(card.shadowRoot?.querySelector(".hm-filter-meta")?.textContent).toContain("Unit 100 h");
    expect(card.shadowRoot?.querySelector(".hm-filter-meta")?.textContent).toContain("Fan 90 h");

    // Advance 10s interval timer so relative clock tick branch runs cleanly.
    vi.advanceTimersByTime(10_500);
    await card.updateComplete;
    card.remove();
  });

  it("keeps gateway telemetry visible with 0 units and hides admin quick links when URLs are null", async () => {
    const card = document.createElement("mv-test-maintenance-card") as MeltemHealthMaintenanceCard;
    card.setConfig({ show_header: true });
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
      expect(ovCard.shadowRoot?.querySelector(".hm-title")?.textContent).toBe("Gateway & Filters");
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
      expect(diagCard.shadowRoot?.querySelector(".hm-title")?.textContent).toBe(
        "Units & Diagnostics",
      );
    });
    expect(diagCard.shadowRoot?.querySelector(".hm-kpi-grid")).toBeNull();
    diagCard.shadowRoot?.querySelector<HTMLButtonElement>(".hm-unit-summary")?.click();
    await diagCard.updateComplete;
    // Healthy groups collapsed by default with 1-line summary + Show all 5 groups toggle
    expect(diagCard.shadowRoot?.querySelectorAll(".hm-group-row").length).toBe(0);
    const toggleBtn = diagCard.shadowRoot?.querySelector<HTMLButtonElement>(".hm-groups-toggle");
    expect(toggleBtn?.textContent).toContain("Show all 5 groups");
    toggleBtn?.click();
    await diagCard.updateComplete;
    expect(diagCard.shadowRoot?.querySelectorAll(".hm-group-row").length).toBe(5);
    diagCard.remove();
  });
});
