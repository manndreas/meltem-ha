import { afterEach, describe, expect, it, vi } from "vitest";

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
import type { SystemHealthPayload, SystemHealthUnitPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import type { HomeAssistant } from "../src/types.ts";

defineElementOnce("mv-test-system-health-card", MeltemSystemHealthCard);

const NOW_ISO = "2026-12-22T20:00:00Z";
const NOW_MS = Date.parse(NOW_ISO);

function makeUnit(overrides: Partial<SystemHealthUnitPayload> = {}): SystemHealthUnitPayload {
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

function makePayload(overrides: Partial<SystemHealthPayload> = {}): SystemHealthPayload {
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
});

describe("MeltemSystemHealthCard DOM & interactions", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.useRealTimers();
  });

  it("renders skeleton, error + retry, and calm empty states", async () => {
    expect(MeltemSystemHealthCard.getStubConfig().type).toBe("custom:meltem-system-health-card");
    expect(MeltemSystemHealthCard.getConfigForm()).toBeDefined();

    let resolvePending!: (p: SystemHealthPayload) => void;
    const pendingCall = vi.fn(
      () =>
        new Promise<SystemHealthPayload>((res) => {
          resolvePending = res;
        }),
    );

    const card = document.createElement("mv-test-system-health-card") as MeltemSystemHealthCard;
    card.setConfig({ show_header: true, room_navigation_enabled: true });
    document.body.appendChild(card);
    expect(card.getCardSize()).toBe(5);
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
    const retryCard = document.createElement(
      "mv-test-system-health-card",
    ) as MeltemSystemHealthCard;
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
      expect(retryCard.shadowRoot?.querySelector(".sh-kpi-grid")).not.toBeNull();
      expect(retryCard.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
      expect(retryCard.shadowRoot?.querySelector("ha-card")?.classList.contains("tone-amber")).toBe(
        true,
      );
    });
    expect(retryCard.hass).toBeDefined();
    retryCard.remove();
  });

  it("renders gateway diagnostics, opt-in chips, expandable unit health, cumulative disclosure, and admin links", async () => {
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

    const card = document.createElement("mv-test-system-health-card") as MeltemSystemHealthCard;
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
      expect(card.shadowRoot?.querySelector(".sh-title")?.textContent?.trim()).toBe(
        "System & Modbus-Status",
      );
    });

    // Optional chips & callout render cleanly.
    const chips = Array.from(card.shadowRoot?.querySelectorAll(".sh-chip-row .mv-chip") ?? []);
    expect(chips.length).toBe(5);
    (chips[0] as HTMLButtonElement).click();
    (chips[1] as HTMLButtonElement).click();
    (chips[2] as HTMLButtonElement).click();
    expect(moreInfos).toEqual(["sensor.gw_rf_load", "sensor.gw_rf_msgs", "sensor.gw_uptime"]);
    expect(card.shadowRoot?.querySelector(".mv-alert-row.sh-callout")?.textContent).toContain(
      "Timeout on slave 3",
    );

    // Clicking gateway connectivity pill and KPI opens more-info.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-gateway-head-badges button")?.click();
    card.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-kpi-tile")?.click();
    expect(moreInfos).toContain("binary_sensor.gw_conn");
    expect(moreInfos).toContain("sensor.gw_devices");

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
    expect(navEvents.length).toBeGreaterThanOrEqual(5);

    unitSummaries?.[0]?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".sh-unit-details").length).toBe(1);

    // Expand cumulative disclosure when disabled -> calm opt-in hint + gateway link.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-disclosure-btn")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".sh-disclosure-body .sh-hint")?.textContent).toContain(
      "standardmäßig deaktiviert",
    );
    card.shadowRoot?.querySelector<HTMLAnchorElement>(".sh-disclosure-body a")?.click();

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

    const card = document.createElement("mv-test-system-health-card") as MeltemSystemHealthCard;
    card.setConfig({ show_header: true, default_expand_diagnostics: true });
    document.body.appendChild(card);

    card.hass = {
      language: "en",
      callWS: vi.fn(async () => payload) as unknown as HomeAssistant["callWS"],
      callService: callService as unknown as HomeAssistant["callService"],
    };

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
    card.remove();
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

    const card = document.createElement("mv-test-system-health-card") as MeltemSystemHealthCard;
    card.setConfig({ show_header: true });
    document.body.appendChild(card);

    card.hass = {
      language: "en",
      callWS: vi.fn(async () =>
        makePayload({
          units: [makeUnit({ read_groups: manyGroups })],
          integration_url: null,
          repairs_url: null,
          gateway: { ...makePayload().gateway!, device_url: null },
        }),
      ) as unknown as HomeAssistant["callWS"],
    };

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
    const zeroUnitsCard = document.createElement(
      "mv-test-system-health-card",
    ) as MeltemSystemHealthCard;
    zeroUnitsCard.setConfig({ show_header: true });
    document.body.appendChild(zeroUnitsCard);
    zeroUnitsCard.hass = {
      language: "en",
      callWS: vi.fn(async () =>
        makePayload({
          units: [],
          integration_url: null,
          repairs_url: null,
          gateway: {
            ...makePayload().gateway!,
            connected: false,
            configured_unit_count: 0,
            available_unit_count: 0,
            mean_response_time_ms: null,
            request_success_rate: null,
            last_answer_iso: null,
            device_url: null,
            entities: {},
          },
        }),
      ) as unknown as HomeAssistant["callWS"],
    };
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
    zeroUnitsCard.remove();
  });

  it("handles fault drill-downs, retrying/unsupported groups, standalone more-info fallback, and reset guards", async () => {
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
        entities: { gateway_connectivity: "binary_sensor.gw_conn" },
      },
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

    const card = document.createElement("mv-test-system-health-card") as MeltemSystemHealthCard;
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
    expect(moreInfos[moreInfos.length - 1]).toBe("binary_sensor.living_conn");
    card.remove();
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
    const callWS = vi.fn(async () => {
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
    });

    const card = document.createElement("mv-test-system-health-card") as MeltemSystemHealthCard;
    card.setConfig({ show_header: true, default_expand_diagnostics: true });
    document.body.appendChild(card);

    card.hass = {
      language: "en",
      states: { "binary_sensor.living_error": { state: "off" } },
      callWS: callWS as unknown as HomeAssistant["callWS"],
      callService: callService as unknown as HomeAssistant["callService"],
    };

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".sh-reset-trigger")).not.toBeNull();
    });
    expect(wsCalls).toBe(1);
    expect(card.shadowRoot?.querySelector(".sh-disclosure-body .sh-hint")?.textContent).toContain(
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
    card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-disclosure-btn")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".sh-disclosure-body")).toBeNull();

    card.remove();
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
  });

  it("handles subscribeMessage push updates and waiting status pill", async () => {
    const pushCallbacks: Array<(msg: SystemHealthPayload) => void> = [];
    const unsub = vi.fn();
    const subscribeMessage = vi.fn(async (cb: (msg: SystemHealthPayload) => void) => {
      pushCallbacks.push(cb);
      cb(
        makePayload({
          gateway: { ...makePayload().gateway!, connected: null },
          units: [makeUnit()],
        }),
      );
      return unsub;
    });

    const card = document.createElement("mv-test-system-health-card") as MeltemSystemHealthCard;
    card.setConfig({ show_header: true });
    document.body.appendChild(card);

    card.hass = {
      language: "en",
      callWS: vi.fn(async () => makePayload()) as unknown as HomeAssistant["callWS"],
      connection: {
        subscribeMessage: subscribeMessage as unknown as NonNullable<
          HomeAssistant["connection"]
        >["subscribeMessage"],
      },
    };

    await vi.waitFor(() => {
      expect(
        card.shadowRoot?.querySelector(".mv-card-header .mv-chip.is-info")?.textContent,
      ).toContain("Waiting for data");
    });
    expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("tone-blue")).toBe(true);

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
  });

  it("hides disabled cumulative disclosure for non-admins, keeps read-only counters, preserves setConfig toggle, handles >4 mixed groups & dual badges, and guards reset lifecycle", async () => {
    // Minor #6: Non-admin (device_url: null) with any_enabled=false hides cumulative disclosure completely.
    const nonAdminHidden = document.createElement(
      "mv-test-system-health-card",
    ) as MeltemSystemHealthCard;
    nonAdminHidden.setConfig({ show_header: true });
    document.body.appendChild(nonAdminHidden);
    nonAdminHidden.hass = {
      language: "en",
      callWS: vi.fn(async () =>
        makePayload({
          integration_url: null,
          repairs_url: null,
          gateway: { ...makePayload().gateway!, device_url: null },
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
        }),
      ) as unknown as HomeAssistant["callWS"],
    };
    await vi.waitFor(() => {
      expect(nonAdminHidden.shadowRoot?.querySelector(".sh-kpi-grid")).not.toBeNull();
    });
    expect(nonAdminHidden.shadowRoot?.querySelector(".sh-disclosure")).toBeNull();
    nonAdminHidden.remove();

    // Restored AP-4 regression: Non-admin with any_enabled=true sees read-only counters without reset button,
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

    const nonAdminCounters = document.createElement(
      "mv-test-system-health-card",
    ) as MeltemSystemHealthCard;
    nonAdminCounters.setConfig({ show_header: true, default_expand_diagnostics: false });
    document.body.appendChild(nonAdminCounters);
    nonAdminCounters.hass = {
      language: "en",
      callWS: vi.fn(async () =>
        makePayload({
          integration_url: null,
          repairs_url: null,
          gateway: { ...makePayload().gateway!, device_url: null },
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
          cumulative: {
            any_enabled: true,
            period_started_at: "2026-12-01T00:00:00Z",
            modbus_attempts_total: 1200,
            modbus_failures_total: 3,
            link_recycles_total: 1,
            failed_read_groups_total: 2,
            write_issues_total: 0,
            reset_button_entity_id: null,
            entities: {},
          },
        }),
      ) as unknown as HomeAssistant["callWS"],
    };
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
    nonAdminCounters.shadowRoot?.querySelector<HTMLButtonElement>(".sh-disclosure-btn")?.click();
    await nonAdminCounters.updateComplete;
    expect(nonAdminCounters.shadowRoot?.querySelector(".sh-cum-grid")).not.toBeNull();
    expect(nonAdminCounters.shadowRoot?.querySelector(".sh-reset-trigger")).toBeNull();

    // Display-only setConfig preserves expanded state; changing default_expand_diagnostics updates it.
    nonAdminCounters.setConfig({ show_header: false, default_expand_diagnostics: false });
    await nonAdminCounters.updateComplete;
    expect(nonAdminCounters.shadowRoot?.querySelector(".sh-disclosure-body")).not.toBeNull();
    nonAdminCounters.setConfig({ show_header: false, default_expand_diagnostics: true });
    await nonAdminCounters.updateComplete;
    expect(nonAdminCounters.shadowRoot?.querySelector(".sh-disclosure-body")).not.toBeNull();
    nonAdminCounters.remove();

    // Minor #7: _confirmReset clears when reset_button_entity_id disappears, German error fallback, and disconnect guard.
    const toasts: string[] = [];
    const onToast = (ev: Event) => {
      toasts.push((ev as CustomEvent<{ message: string }>).detail.message);
    };
    window.addEventListener("hass-notification", onToast);

    let pushHealth!: (p: SystemHealthPayload) => void;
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

    const resetCard = document.createElement(
      "mv-test-system-health-card",
    ) as MeltemSystemHealthCard;
    resetCard.setConfig({ show_header: true, default_expand_diagnostics: true, language: "de" });
    document.body.appendChild(resetCard);

    const withResetPayload = makePayload({
      language: "de",
      cumulative: {
        any_enabled: true,
        period_started_at: null,
        modbus_attempts_total: 10,
        modbus_failures_total: 0,
        link_recycles_total: 0,
        failed_read_groups_total: 0,
        write_issues_total: 0,
        reset_button_entity_id: "button.gw_reset",
        entities: { gateway_reset_diagnostics: "button.gw_reset" },
      },
    });
    resetCard.hass = {
      language: "de",
      callWS: vi.fn(async () => withResetPayload) as unknown as HomeAssistant["callWS"],
      callService: callService as unknown as HomeAssistant["callService"],
      connection: {
        subscribeMessage: vi.fn(async (cb: (p: SystemHealthPayload) => void) => {
          pushHealth = cb;
          cb(withResetPayload);
          return () => {};
        }) as unknown as NonNullable<HomeAssistant["connection"]>["subscribeMessage"],
      },
    };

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
        expect(toasts).toContain("Unbekannter Fehler");
      });

      // Disconnect mid-flight reset -> late rejection suppressed and _resetting cleared.
      toasts.length = 0;
      resetCard.shadowRoot?.querySelector<HTMLButtonElement>(".sh-confirm-submit")?.click();
      await resetCard.updateComplete;
      resetCard.remove();
      rejectPendingReset(new Error("late failure"));
      await Promise.resolve();
      expect(toasts).toEqual([]);
    } finally {
      window.removeEventListener("hass-notification", onToast);
      resetCard.remove();
    }
  });

  it("M13 & M15: uses phrasing <span> inside button.sh-unit-summary and keeps persistent live callout regions mounted", async () => {
    const card = document.createElement("mv-test-system-health-card") as MeltemSystemHealthCard;
    card.setConfig({ show_header: true });
    document.body.appendChild(card);

    let push!: (p: SystemHealthPayload) => void;
    const healthyPayload = makePayload({
      gateway: { ...makePayload().gateway!, last_job_error: null },
      units: [makeUnit({ key: "slave_2", name: "Living", last_room_error: null })],
    });
    card.hass = {
      language: "en",
      callWS: vi.fn(async () => healthyPayload) as unknown as HomeAssistant["callWS"],
      connection: {
        subscribeMessage: vi.fn(async (cb: (p: SystemHealthPayload) => void) => {
          push = cb;
          cb(healthyPayload);
          return () => {};
        }) as unknown as NonNullable<HomeAssistant["connection"]>["subscribeMessage"],
      },
    };

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".sh-unit-summary")).not.toBeNull();
    });
    await card.updateComplete;

    // M13: Zero block <div> elements inside <button class="sh-unit-summary">.
    const summaryBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(".sh-unit-summary")!;
    expect(summaryBtn.querySelectorAll("div")).toHaveLength(0);
    expect(summaryBtn.querySelector("span.sh-unit-left")).not.toBeNull();
    expect(summaryBtn.querySelector("span.sh-unit-text")).not.toBeNull();
    expect(summaryBtn.querySelector("span.sh-unit-name-line")).not.toBeNull();
    expect(summaryBtn.querySelector("span.sh-unit-right")).not.toBeNull();

    // M15: Persistent live-region callout wrapper mounted with .is-empty when healthy, then populated on error.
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
        gateway: { ...makePayload().gateway!, last_job_error: "Modbus timeout" },
        units: [makeUnit({ key: "slave_2", name: "Living", last_room_error: "CRC error" })],
      }),
    );
    await card.updateComplete;
    expect(gwCalloutLive?.classList.contains("is-empty")).toBe(false);
    expect(gwCalloutLive?.querySelector(".sh-callout")?.textContent).toContain("Modbus timeout");
    expect(unitCalloutLive?.classList.contains("is-empty")).toBe(false);
    expect(unitCalloutLive?.querySelector(".sh-callout")?.textContent).toContain("CRC error");

    card.remove();
  });
});
