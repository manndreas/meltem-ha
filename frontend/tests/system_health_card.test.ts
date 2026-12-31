import { describe, expect, it, vi } from "vitest";

import { MeltemSystemHealthCard } from "../src/cards/system_health/system-health-card.ts";
import type { SystemHealthPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import { WS_COMMANDS } from "../src/shared/ws_commands.ts";
import {
  makeGatewayPairingPayload,
  makeSystemHealthPayload as makePayload,
  makeSystemHealthReadGroup as makeReadGroup,
  makeSystemHealthCumulative,
  makeSystemHealthGateway,
  makeSystemHealthSelfTest,
  makeSystemHealthUnit as makeUnit,
  makeSystemHealthWriteItem as makeWriteItem,
} from "./helpers/fixtures.ts";
import {
  captureEvents,
  createDeferred,
  makeMockHass,
  makeSubHass,
  mockCallWS,
} from "./helpers/hass.ts";
import {
  CARD_TAG,
  makeResetCumulative,
  mountHealthCard,
  mustQuery,
  query,
  queryAll,
  WS_TYPE,
} from "./helpers/system_health.ts";

defineElementOnce(CARD_TAG, MeltemSystemHealthCard);

describe("MeltemSystemHealthCard rendering & diagnostics", () => {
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
      const postError = mustQuery(card, '.sh-post-error[role="alert"]');
      expect(postError.classList.contains("is-empty")).toBe(true);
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

    // Header renders <h2> landmark and circular warn icon badge when attention is needed.
    expect(query(card, ".mv-card-header h2.mv-card-title")).not.toBeNull();
    expect(query(card, ".mv-icon-badge.is-warn")).not.toBeNull();

    // Uptime is combined into KPI tile 4 instead of pushed into the optional chip row (2 RF buttons + 2 warn spans).
    const kpiTiles = queryAll(card, ".sh-kpi-grid .mv-kpi-tile");
    expect(kpiTiles).toHaveLength(4);
    expect(mustQuery(kpiTiles[3], ".sh-kpi-sub").textContent?.trim()).toBe(
      "Betriebszeit: 12,4\u00a0T.",
    );
    expect(queryAll(card, ".sh-col-gateway .sh-chip-row .mv-chip")).toHaveLength(4);
    const optChipButtons = queryAll<HTMLButtonElement>(
      card,
      ".sh-col-gateway .sh-chip-row button.mv-chip",
    );
    expect(optChipButtons).toHaveLength(2);
    for (const btn of optChipButtons) btn.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.gw_rf_load",
      "sensor.gw_rf_msgs",
    ]);
    expect(mustQuery(card, ".mv-alert-row.sh-callout").textContent).toContain("Timeout on slave 3");

    // Clicking gateway connectivity pill and KPI opens more-info.
    mustQuery<HTMLButtonElement>(card, ".sh-gateway-head-badges button").click();
    mustQuery<HTMLButtonElement>(card, "button.mv-kpi-tile").click();
    expect(moreInfo.events.map((e) => e.entityId)).toContain("binary_sensor.gw_conn");
    expect(moreInfo.events.map((e) => e.entityId)).toContain("sensor.gw_devices");

    // Faulted Bathroom sorts to top and auto-expands on initial load; healthy Living Room stays collapsed at index 1.
    const unitSummaries = queryAll<HTMLButtonElement>(card, ".sh-unit-summary");
    expect(unitSummaries).toHaveLength(2);
    expect(unitSummaries[0].hasAttribute("aria-label")).toBe(false);
    expect(unitSummaries[1].hasAttribute("aria-label")).toBe(false);
    expect(unitSummaries[0].textContent).toContain("Bathroom");
    expect(unitSummaries[0].textContent).toContain("Schreibfehler");
    expect(unitSummaries[0].getAttribute("aria-expanded")).toBe("true");
    expect(unitSummaries[0].getAttribute("aria-controls")).toBe("sh-unit-panel-slave_3");
    expect(unitSummaries[1].textContent).toContain("Living Room");
    expect(unitSummaries[1].getAttribute("aria-expanded")).toBe("false");
    expect(queryAll(card, ".sh-unit-details")).toHaveLength(1);

    // Expand Living Room too: empty recent_writes omits Recent commands section completely; Bathroom shows 2 writes.
    unitSummaries[1].click();
    await card.updateComplete;

    expect(queryAll(card, ".sh-unit-details")).toHaveLength(2);
    expect(query(card, "#sh-unit-panel-slave_2")).not.toBeNull();
    expect(mustQuery(card, "#sh-unit-panel-slave_2").textContent).not.toContain(
      "Keine aktuellen Befehlsrückmeldungen",
    );
    expect(mustQuery(card, "#sh-unit-panel-slave_2").textContent).not.toContain("Letzte Befehle");
    expect(queryAll(card, ".sh-write-row")).toHaveLength(2);
    expect(mustQuery(card, ".sh-write-err").textContent).toContain("Write refused");

    // Click Open room & Device page links (Bathroom first due to urgency sort) + admin footer quick links.
    const detailLinks = queryAll<HTMLAnchorElement>(card, ".sh-detail-actions a");
    expect(detailLinks).toHaveLength(4);
    detailLinks[0].click();
    expect(window.location.pathname).toBe("/room-slave-3");
    detailLinks[1].click();
    expect(window.location.pathname).toBe("/config/devices/device/dev_3");

    // Cmd-click does not hijack default browser navigation.
    const metaClick = new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true });
    mustQuery<HTMLAnchorElement>(card, ".sh-links-footer a").dispatchEvent(metaClick);
    expect(metaClick.defaultPrevented).toBe(false);

    const footerLinks = queryAll<HTMLAnchorElement>(card, ".sh-links-footer a");
    expect(footerLinks).toHaveLength(4);
    footerLinks[0].click();
    expect(window.location.pathname).toBe("/config/integrations/integration/meltem_ventilation");
    footerLinks[1].click();
    expect(window.location.pathname).toBe("/config/repairs");
    footerLinks[2].click();
    expect(window.location.pathname).toBe("/config/devices/device/dev_gw");
    expect(footerLinks[3].classList.contains("sh-report-issue-link")).toBe(true);
    expect(footerLinks[3].getAttribute("aria-label")).toBe("Problem melden (öffnet in neuem Tab)");
    expect(nav.events).toHaveLength(5);

    unitSummaries[0].click();
    await card.updateComplete;
    expect(queryAll(card, ".sh-unit-details")).toHaveLength(1);

    // Cumulative disclosure is hidden completely when cumulative.any_enabled is false (even for admins),
    // while the admin self-test disclosure stays collapsed by default.
    expect(query(card, ".sh-cumulative-toggle")).toBeNull();
    expect(mustQuery(card, ".sh-selftest-toggle").getAttribute("aria-expanded")).toBe("false");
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
            issue_report_url: null,
            self_test: null,
            gateway: makeSystemHealthGateway({ device_url: null }),
          }),
      }),
    );

    await vi.waitFor(() => {
      expect(query(healthyCard, ".sh-unit-summary")).not.toBeNull();
    });
    expect(query(healthyCard, ".sh-links-footer")).toBeNull();
    const healthyBadge = mustQuery(healthyCard, ".mv-icon-badge");
    expect(healthyBadge.className).not.toMatch(/\bis-(?:warn|error|info|off)\b/);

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

    // Offline gateway keeps KPI tiles calm/muted, omits duplicate Disconnected badge when header is shown,
    // and routes clicking the header Gateway offline pill to gateway_connectivity More-Info.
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
              request_success_rate: 12,
              last_answer_iso: null,
              entities: {
                gateway_connectivity: "binary_sensor.gw_conn",
              },
            }),
          }),
      }),
    );
    const offlineMoreInfo = captureEvents<{ entityId: string }>(offlineUnitsCard, "hass-more-info");
    await vi.waitFor(() => {
      expect(query(offlineUnitsCard, ".sh-kpi-grid")).not.toBeNull();
    });
    const offlineTiles = queryAll(offlineUnitsCard, ".sh-kpi-grid .mv-kpi-tile");
    expect(offlineTiles.every((tile) => !tile.classList.contains("is-error"))).toBe(true);
    expect(query(offlineUnitsCard, ".sh-kpi-dot")).toBeNull();
    expect(query(offlineUnitsCard, ".mv-icon-badge.is-error")).not.toBeNull();
    const headerOfflineBtn = mustQuery<HTMLButtonElement>(
      offlineUnitsCard,
      ".mv-card-header button.mv-chip.is-error",
    );
    expect(headerOfflineBtn.textContent).toContain("Gateway offline");
    headerOfflineBtn.click();
    expect(offlineMoreInfo.events.map((e) => e.entityId)).toEqual(["binary_sensor.gw_conn"]);
    expect(mustQuery(offlineUnitsCard, ".sh-gateway-head-badges").textContent).not.toContain(
      "Disconnected",
    );
    // Headerless card keeps the gateway section Disconnected badge visible.
    offlineUnitsCard.setConfig({ show_header: false });
    await offlineUnitsCard.updateComplete;
    expect(mustQuery(offlineUnitsCard, ".sh-gateway-head-badges").textContent).toContain(
      "Disconnected",
    );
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
            can_manage_gateway: false,
            pairing: null,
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
    expect(query(zeroUnitsCard, ".mv-icon-badge.is-error")).not.toBeNull();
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
        entities: {
          gateway_connectivity: "binary_sensor.gw_conn",
          gateway_uptime: "sensor.gw_uptime",
        },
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

    // Uptime is combined into KPI tile 4 (fallback more-info opens gateway_uptime when gateway_last_answer is absent).
    const gwChips = queryAll(card, ".sh-col-gateway .sh-chip-row .mv-chip");
    expect(gwChips).toHaveLength(2);
    expect(gwChips.every((el) => el.tagName === "SPAN")).toBe(true);

    const kpiTiles = queryAll(card, ".sh-kpi-grid .mv-kpi-tile");
    expect(kpiTiles[0].classList.contains("is-warn")).toBe(true);
    expect(query(kpiTiles[0], ".sh-kpi-dot.warn")).not.toBeNull();
    expect(mustQuery(kpiTiles[3], ".sh-kpi-sub").textContent?.trim()).toBe("Uptime: 5.0 d");
    (kpiTiles[3] as HTMLButtonElement).click();
    expect(moreInfo.events.at(-1)?.entityId).toBe("sensor.gw_uptime");
    moreInfo.clear();

    // Faulted Living Room auto-expands on initial load; expand Hallway as well.
    const summaries = queryAll<HTMLButtonElement>(card, ".sh-unit-summary");
    expect(summaries).toHaveLength(2);
    expect(queryAll(summaries[0], ".mv-chip.is-compact").map((b) => b.textContent?.trim())).toEqual(
      ["Fault"],
    );
    expect(summaries[0].getAttribute("aria-expanded")).toBe("true");
    expect(mustQuery(summaries[0], ".sh-unit-sub").textContent?.trim()).toBe("−52 dBm · RF 40 s");

    summaries[1].click();
    await card.updateComplete;

    // Duplicate RF RSSI and RF age chips are omitted from expanded unit details (already shown in .sh-unit-sub).
    const [livingDetails, hallwayDetails] = queryAll(card, ".sh-unit-details");
    const unitChipBtns = queryAll<HTMLButtonElement>(livingDetails, ".sh-chip-row button");
    expect(unitChipBtns).toHaveLength(7);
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
      ]),
    );
    expect(moreInfo.events.map((e) => e.entityId)).not.toContain("sensor.living_rssi");
    expect(moreInfo.events.map((e) => e.entityId)).not.toContain("sensor.living_rf_age");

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
    expect(query(hallwayDetails, ".sh-detail-actions button:not(.is-danger)")).toBeNull();
    expect(query(hallwayDetails, '.sh-detail-actions button[data-action="unbind"]')).not.toBeNull();
    const hallwayLinks = queryAll<HTMLAnchorElement>(hallwayDetails, ".sh-detail-actions a");
    expect(hallwayLinks).toHaveLength(1);
    expect(hallwayLinks[0].getAttribute("href")).toBe("/config/devices/device/dev_3");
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
            issue_report_url: null,
            can_manage_gateway: false,
            self_test: null,
            pairing: null,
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
            issue_report_url: null,
            self_test: null,
            can_manage_gateway: false,
            pairing: null,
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

  it("renders >4 mixed read groups, urgency-sorted triage order, dedicated write-issue badges, and manual collapse persistence", async () => {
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

    const payload = makePayload({
      units: [
        makeUnit({
          key: "slave_6",
          name: "Healthy Unit",
        }),
        makeUnit({
          key: "slave_4",
          name: "Unknown Unit",
          available: false,
          connectivity: null,
        }),
        makeUnit({
          key: "slave_5",
          name: "Stale Write Unit",
          data_health_stale: true,
          recent_writes: [makeWriteItem({ status: "unconfirmed" })],
        }),
        makeUnit({
          key: "slave_7",
          name: "Write Failed Unit",
          recent_writes: [makeWriteItem({ status: "failed", last_error: "Bus busy" })],
        }),
        makeUnit({
          key: "slave_8",
          name: "Write Mismatch Unit",
          recent_writes: [makeWriteItem({ status: "mismatch" })],
        }),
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
      ],
    });
    const { hass, push } = makeSubHass(payload);
    const card = mountHealthCard({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryAll(card, ".sh-unit-summary")).toHaveLength(7);
    });

    // Urgency sort: Offline -> Fault -> Write issues (preserving order: Stale Write, Write Failed, Write Mismatch) -> Unknown -> Healthy.
    const summaryEls = queryAll<HTMLButtonElement>(card, ".sh-unit-summary");
    expect(summaryEls.map((el) => mustQuery(el, ".sh-unit-name").textContent?.trim())).toEqual([
      "Offline Unit",
      "Dual Fault Stale",
      "Stale Write Unit",
      "Write Failed Unit",
      "Write Mismatch Unit",
      "Unknown Unit",
      "Healthy Unit",
    ]);

    // Badge checks: write-issue units show dedicated Write issue chip (not mislabeled solely as Stale or Healthy).
    expect(summaryEls[0].textContent).toContain("Offline");
    expect(
      queryAll(summaryEls[1], ".mv-chip.is-compact").map((el) => el.textContent?.trim()),
    ).toEqual(["Stale", "Fault"]);
    expect(
      queryAll(summaryEls[2], ".mv-chip.is-compact").map((el) => el.textContent?.trim()),
    ).toEqual(["Write issue", "Stale"]);
    expect(
      queryAll(summaryEls[3], ".mv-chip.is-compact").map((el) => el.textContent?.trim()),
    ).toEqual(["Write issue"]);
    expect(query(summaryEls[3], ".mv-chip.is-error")).not.toBeNull();
    expect(query(summaryEls[3], ".sh-dot.fault")).not.toBeNull();
    expect(
      queryAll(summaryEls[4], ".mv-chip.is-compact").map((el) => el.textContent?.trim()),
    ).toEqual(["Write issue"]);
    expect(query(summaryEls[4], ".mv-chip.is-warn")).not.toBeNull();
    expect(query(summaryEls[4], ".sh-dot.stale")).not.toBeNull();
    expect(summaryEls[5].textContent).toContain("Waiting");
    expect(summaryEls[6].textContent).toContain("Healthy");

    // All 5 unhealthy units auto-expand on initial load; Unknown and Healthy stay collapsed.
    expect(summaryEls.map((el) => el.getAttribute("aria-expanded"))).toEqual([
      "true",
      "true",
      "true",
      "true",
      "true",
      "false",
      "false",
    ]);

    // >4 mixed groups on already-auto-expanded Dual Fault Stale: 2 issue groups shown; 4 healthy behind toggle.
    const faultDetails = mustQuery(card, "#sh-unit-panel-slave_2");
    expect(queryAll(faultDetails, ".sh-group-row")).toHaveLength(2);
    expect(mustQuery(faultDetails, ".sh-groups-toggle").textContent).toContain("Show all 6 groups");

    // Manually collapsing Offline Unit is respected across subsequent live payload pushes.
    summaryEls[0].click();
    await card.updateComplete;
    expect(summaryEls[0].getAttribute("aria-expanded")).toBe("false");

    push({ ...payload });
    await card.updateComplete;
    expect(
      queryAll<HTMLButtonElement>(card, ".sh-unit-summary")[0].getAttribute("aria-expanded"),
    ).toBe("false");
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
      issue_report_url: null,
      self_test: null,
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

  it("renders prominent Device settings & schedules navigation entry when device_config_path is configured", async () => {
    const nav = captureEvents(window, "location-changed");
    const nonAdminPayload = makePayload({
      language: "en",
      integration_url: null,
      repairs_url: null,
      issue_report_url: null,
      self_test: null,
      gateway: makeSystemHealthGateway({ device_url: null }),
    });

    const card = mountHealthCard(
      {
        show_header: true,
        device_config_path: "device-config",
        show_support_links: false,
      },
      makeMockHass({ language: "en", callWS: async () => nonAdminPayload }),
    );
    await vi.waitFor(() => {
      expect(query(card, ".sh-device-config-link")).not.toBeNull();
    });

    const link = mustQuery<HTMLAnchorElement>(card, ".sh-device-config-link");
    expect(link.textContent?.trim()).toBe("Device settings & schedules");
    link.click();
    expect(window.location.pathname).toBe("/device-config");
    expect(nav.events).toHaveLength(1);

    // Explicit room_navigation_enabled: false hides the entry even when device_config_path is set.
    card.setConfig({
      show_header: true,
      device_config_path: "device-config",
      room_navigation_enabled: false,
      show_support_links: false,
    });
    await card.updateComplete;
    expect(query(card, ".sh-device-config-link")).toBeNull();
    expect(query(card, ".sh-footer")).toBeNull();

    // Unsafe scheme URLs are rejected during config normalization.
    card.setConfig({
      show_header: true,
      device_config_path: "javascript:alert(1)",
      show_support_links: false,
    });
    await card.updateComplete;
    expect(query(card, ".sh-device-config-link")).toBeNull();

    // Localized German label renders cleanly when configured.
    card.setConfig({
      show_header: true,
      device_config_path: "device-config",
      language: "de",
      show_support_links: false,
    });
    await card.updateComplete;
    expect(mustQuery(card, ".sh-device-config-link").textContent?.trim()).toBe(
      "Geräteeinstellungen & Zeitprogramme",
    );
  });

  it("renders gateway hardware subtitle, clock status chips, collapsed-by-default admin management disclosure, and hides admin controls for non-admins", async () => {
    const wsCalls: Array<Record<string, unknown>> = [];
    let failSync = false;
    let dstSupported = false;
    const { hass, push } = makeSubHass(
      makePayload({
        entry_id: "entry_1",
        can_manage_gateway: true,
        gateway: makeSystemHealthGateway({
          model_id: "BRDG-02EM23",
          sw_version: "65332",
          sw_build_date: "2023-10-18",
          clock_status: "tz_mismatch",
          free_slot_count: 13,
          free_slaves: [4, 5, 6],
        }),
        pairing: makeGatewayPairingPayload({ status: "idle" }),
      }),
      {
        callWS: async (msg) => {
          wsCalls.push(msg);
          if (msg.type === "meltem_ventilation/sync_gateway_time_settings") {
            if (failSync) throw new Error("Sync failed");
            return {
              clock_status: "synced",
              dst_type: dstSupported ? 1 : 0,
              tz_offset_minutes: 60,
              dst_rule_supported: dstSupported,
              clock_drift_seconds: 0,
            };
          }
          return { ok: true };
        },
      },
    );

    const card = mountHealthCard({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(query(card, ".sh-gw-hw-sub")).not.toBeNull();
    });

    // Hardware subtitle and clock chip render cleanly.
    expect(mustQuery(card, ".sh-gw-hw-sub").textContent?.trim()).toBe(
      "BRDG-02EM23 · FW 65332 (2023-10-18)",
    );
    expect(mustQuery(card, ".sh-gateway-head-badges").textContent).toContain("Timezone mismatch");

    // Admin gateway management disclosure is collapsed by default.
    const mgmtToggle = mustQuery<HTMLButtonElement>(card, ".sh-gw-mgmt-toggle");
    expect(mgmtToggle.getAttribute("aria-expanded")).toBe("false");
    expect(query(card, "#sh-gw-mgmt-panel")).toBeNull();

    // Expanding shows Pair unit, Sync timezone, and Reboot gateway actions.
    mgmtToggle.click();
    await card.updateComplete;
    expect(mgmtToggle.getAttribute("aria-expanded")).toBe("true");
    expect(query(card, "#sh-gw-mgmt-panel")).not.toBeNull();

    // Sync timezone error -> alert appears and dismisses; success with non-EU DST shows note.
    failSync = true;
    mustQuery<HTMLButtonElement>(card, '[data-action="sync-tz"]').click();
    await vi.waitFor(() => {
      expect(mustQuery(card, "#sh-gw-mgmt-panel .mv-error-box").textContent).toContain(
        "Sync failed",
      );
    });
    mustQuery<HTMLButtonElement>(card, "#sh-gw-mgmt-panel .mv-error-box .mv-retry-btn").click();
    await card.updateComplete;
    expect(query(card, "#sh-gw-mgmt-panel .mv-error-box")).toBeNull();

    failSync = false;
    dstSupported = false;
    const syncBtn = mustQuery<HTMLButtonElement>(card, '[data-action="sync-tz"]');
    syncBtn.click();
    await vi.waitFor(() => {
      expect(
        wsCalls.filter((m) => m.type === "meltem_ventilation/sync_gateway_time_settings"),
      ).toHaveLength(2);
    });
    await card.updateComplete;
    await Promise.resolve();
    await card.updateComplete;
    dstSupported = true;
    syncBtn.click();
    await vi.waitFor(() => {
      expect(
        wsCalls.filter((m) => m.type === "meltem_ventilation/sync_gateway_time_settings"),
      ).toHaveLength(3);
    });
    await card.updateComplete;

    // Self-test running disables gateway management buttons.
    push(
      makePayload({
        entry_id: "entry_1",
        can_manage_gateway: true,
        self_test: makeSystemHealthSelfTest({ status: "running", can_run: false }),
      }),
    );
    await card.updateComplete;
    expect(mustQuery<HTMLButtonElement>(card, '[data-action="sync-tz"]').disabled).toBe(true);
    expect(mustQuery<HTMLButtonElement>(card, '[data-action="reboot"]').disabled).toBe(true);

    // Non-admin hides gateway management disclosure and unit Unbind button completely.
    push(
      makePayload({
        entry_id: "entry_1",
        can_manage_gateway: false,
        pairing: null,
        self_test: null,
        units: [makeUnit({ key: "slave_2", name: "Living", available: true })],
      }),
    );
    await card.updateComplete;
    expect(query(card, ".sh-gw-mgmt-toggle")).toBeNull();
    // Expand unit details for non-admin: no Unbind button.
    mustQuery<HTMLButtonElement>(card, ".sh-unit-summary").click();
    await card.updateComplete;
    expect(query(card, '[data-action="unbind"]')).toBeNull();
  });

  it("handles native Reboot & Unbind confirmation dialogs, 10 s reload holdover, empty-gateway onboarding, and lazy pairing dialog", async () => {
    const wsCalls: Array<Record<string, unknown>> = [];
    let failReboot = false;
    let failUnbind = false;
    const { hass, push } = makeSubHass(
      makePayload({
        entry_id: "entry_1",
        can_manage_gateway: true,
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living Room",
            slave: 2,
            available: true,
          }),
        ],
      }),
      {
        callWS: async (msg) => {
          wsCalls.push(msg);
          if (msg.type === "meltem_ventilation/reboot_gateway") {
            if (failReboot) throw new Error("Reboot blocked");
            return { rebooted: true };
          }
          if (msg.type === "meltem_ventilation/unbind_unit") {
            if (failUnbind) throw new Error("Unbind blocked");
            return { slave: 2, removed_from_ha: true, reloading: true };
          }
          return { ok: true };
        },
      },
    );

    const card = mountHealthCard({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(query(card, ".sh-gw-mgmt-toggle")).not.toBeNull();
    });

    // Open Reboot dialog -> Cancel closes cleanly; Confirm error shows banner in panel; Confirm success arms holdover.
    mustQuery<HTMLButtonElement>(card, ".sh-gw-mgmt-toggle").click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, '[data-action="reboot"]').click();
    await card.updateComplete;
    const confirmDlg = mustQuery<HTMLDialogElement>(card, "dialog.sh-confirm-dialog");
    expect(confirmDlg.open).toBe(true);
    expect(confirmDlg.hasAttribute("role")).toBe(false);
    expect(confirmDlg.hasAttribute("aria-modal")).toBe(false);
    // Cancel button closes dialog.
    mustQuery<HTMLButtonElement>(card, ".sh-dialog-cancel").click();
    await card.updateComplete;
    expect(confirmDlg.open).toBe(false);

    // Confirm reboot error keeps modal OPEN and displays alert visibly inside modal; dismissing & closing clears error.
    failReboot = true;
    mustQuery<HTMLButtonElement>(card, '[data-action="reboot"]').click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, '[data-action="confirm-modal"]').click();
    await vi.waitFor(() => {
      expect(confirmDlg.open).toBe(true);
      expect(
        mustQuery(confirmDlg, '.sh-dialog-error[role="alert"] .mv-error-box').textContent,
      ).toContain("Reboot blocked");
    });
    // Error is not duplicated inside management panel while modal is open.
    expect(query(card, "#sh-gw-mgmt-panel .mv-error-box")).toBeNull();
    // Dismissing the error box inside the modal clears it cleanly.
    const modalDismissBtn = mustQuery<HTMLButtonElement>(
      confirmDlg,
      ".sh-dialog-error .mv-retry-btn",
    );
    modalDismissBtn.focus();
    modalDismissBtn.click();
    await card.updateComplete;
    expect(query(confirmDlg, ".sh-dialog-error .mv-error-box")).toBeNull();

    // Closing modal after a failure also clears error so next open starts clean.
    mustQuery<HTMLButtonElement>(card, '[data-action="confirm-modal"]').click();
    await vi.waitFor(() => {
      expect(query(confirmDlg, ".sh-dialog-error .mv-error-box")).not.toBeNull();
    });
    mustQuery<HTMLButtonElement>(card, ".sh-dialog-cancel").click();
    await card.updateComplete;
    expect(confirmDlg.open).toBe(false);
    expect(query(card, "#sh-gw-mgmt-panel .mv-error-box")).toBeNull();

    failReboot = false;
    mustQuery<HTMLButtonElement>(card, '[data-action="reboot"]').click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, '[data-action="confirm-modal"]').click();
    await vi.waitFor(() => {
      expect(confirmDlg.open).toBe(false);
      expect(wsCalls.filter((m) => m.type === "meltem_ventilation/reboot_gateway")).toHaveLength(3);
    });

    // During 10 s reload holdover, transient `{ found: false }` retains last payload with reloading banner and disables gateway actions.
    push(makePayload({ found: false, gateway: null, units: [] }));
    await card.updateComplete;
    expect(query(card, ".sh-reload-banner")).not.toBeNull();
    expect(query(card, ".sh-kpi-grid")).not.toBeNull();
    expect(mustQuery<HTMLButtonElement>(card, ".sh-gw-mgmt-pair").disabled).toBe(true);
    expect(mustQuery<HTMLButtonElement>(card, '[data-action="sync-tz"]').disabled).toBe(true);
    expect(mustQuery<HTMLButtonElement>(card, '[data-action="reboot"]').disabled).toBe(true);

    // Next `{ found: true }` clears the holdover banner immediately.
    push(
      makePayload({
        found: true,
        entry_id: "entry_1",
        can_manage_gateway: true,
        units: [makeUnit({ key: "slave_2", name: "Living Room", slave: 2 })],
      }),
    );
    await card.updateComplete;
    expect(query(card, ".sh-reload-banner")).toBeNull();

    // Collapse gateway management disclosure, expand unit -> Unbind error stays visible inside open modal!
    mustQuery<HTMLButtonElement>(card, ".sh-gw-mgmt-toggle").click();
    await card.updateComplete;
    expect(query(card, "#sh-gw-mgmt-panel")).toBeNull();
    mustQuery<HTMLButtonElement>(card, ".sh-unit-summary").click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, '[data-action="unbind"]').click();
    await card.updateComplete;
    expect(confirmDlg.open).toBe(true);
    failUnbind = true;
    mustQuery<HTMLButtonElement>(card, '[data-action="confirm-modal"]').click();
    await vi.waitFor(() => {
      expect(confirmDlg.open).toBe(true);
      expect(
        mustQuery(confirmDlg, '.sh-dialog-error[role="alert"] .mv-error-box').textContent,
      ).toContain("Unbind blocked");
    });
    failUnbind = false;
    mustQuery<HTMLButtonElement>(card, '[data-action="confirm-modal"]').click();
    await vi.waitFor(() => {
      expect(wsCalls.filter((m) => m.type === "meltem_ventilation/unbind_unit")).toHaveLength(2);
      expect(confirmDlg.open).toBe(false);
    });

    // Empty gateway (0 units): omits idle self-test, shows admin "+ Pair first unit" onboarding CTA.
    push(
      makePayload({
        found: true,
        entry_id: "entry_1",
        can_manage_gateway: true,
        units: [],
        self_test: makeSystemHealthSelfTest({ status: "idle", units: [] }),
        pairing: makeGatewayPairingPayload({ status: "awaiting_completion", slave: 4 }),
      }),
    );
    await card.updateComplete;
    expect(query(card, ".sh-selftest-toggle")).toBeNull();
    const pairFirstBtn = mustQuery<HTMLButtonElement>(card, '[data-action="pair-first"]');
    expect(pairFirstBtn.textContent).toContain("Resume pairing");

    // Clicking button lazy-loads <mv-pairing-dialog> and opens it.
    pairFirstBtn.click();
    await vi.waitFor(() => {
      const pairingEl = query<HTMLElement & { open?: boolean }>(card, "mv-pairing-dialog");
      expect(pairingEl).not.toBeNull();
      expect(pairingEl?.open).toBe(true);
    });

    // Dispatch dialog events: completed with reloading=true clears stale pairing in holdover & disables actions!
    const pairingEl = mustQuery(card, "mv-pairing-dialog");
    pairingEl.dispatchEvent(
      new CustomEvent("mv-pairing-refresh", { bubbles: true, composed: true }),
    );
    pairingEl.dispatchEvent(
      new CustomEvent("mv-pairing-undone", {
        detail: { slave: 4 },
        bubbles: true,
        composed: true,
      }),
    );
    pairingEl.dispatchEvent(
      new CustomEvent("mv-pairing-completed", {
        detail: { unitKey: "slave_4", slave: 4, name: "Office", reloading: true },
        bubbles: true,
        composed: true,
      }),
    );
    await card.updateComplete;
    expect((pairingEl as HTMLElement & { open?: boolean }).open).toBe(false);

    // Transient { found: false } during holdover renders reloading banner, clears stale pairing badge, disables CTA.
    push(makePayload({ found: false, gateway: null, units: [] }));
    await card.updateComplete;
    expect(query(card, ".sh-reload-banner")).not.toBeNull();
    expect(mustQuery(card, '[data-action="pair-first"]').textContent).toContain("Pair first unit");
    expect(mustQuery<HTMLButtonElement>(card, '[data-action="pair-first"]').disabled).toBe(true);

    // Recover payload; completed with reloading=false does NOT arm holdover.
    push(
      makePayload({
        found: true,
        entry_id: "entry_1",
        can_manage_gateway: true,
        units: [],
        pairing: makeGatewayPairingPayload({ status: "idle" }),
      }),
    );
    await card.updateComplete;
    expect(query(card, ".sh-reload-banner")).toBeNull();
    pairingEl.dispatchEvent(
      new CustomEvent("mv-pairing-completed", {
        detail: { unitKey: "slave_4", slave: 4, name: "Office", reloading: false },
        bubbles: true,
        composed: true,
      }),
    );
    push(makePayload({ found: false, gateway: null, units: [] }));
    await card.updateComplete;
    expect(query(card, ".sh-reload-banner")).toBeNull();

    // Background pairing failure surfaces Pairing failed chip until acknowledged by Start over.
    push(
      makePayload({
        found: true,
        entry_id: "entry_1",
        can_manage_gateway: true,
        units: [],
        pairing: makeGatewayPairingPayload({
          status: "failed",
          error_code: "no_answer",
          started_at: "2026-12-30T12:00:00Z",
          finished_at: "2026-12-30T12:00:45Z",
          slave: 4,
        }),
      }),
    );
    await card.updateComplete;
    expect(mustQuery(card, ".sh-gw-mgmt-toggle").textContent).toContain("Pairing failed");
    expect(mustQuery(card, '[data-action="pair-first"]').textContent).toContain("Pairing failed");
    mustQuery(card, "mv-pairing-dialog").dispatchEvent(
      new CustomEvent("mv-pairing-failure-acknowledged", {
        detail: { failureKey: "2026-12-30T12:00:00Z|2026-12-30T12:00:45Z|no_answer|4" },
        bubbles: true,
        composed: true,
      }),
    );
    await card.updateComplete;
    expect(mustQuery(card, ".sh-gw-mgmt-toggle").textContent).not.toContain("Pairing failed");
    expect(mustQuery(card, '[data-action="pair-first"]').textContent).toContain("Pair first unit");

    mustQuery(card, "mv-pairing-dialog").dispatchEvent(
      new CustomEvent("mv-pairing-close", { bubbles: true, composed: true }),
    );
    await card.updateComplete;

    // Resumable pairing auto-expands management disclosure unless user collapses it while running.
    push(
      makePayload({
        found: true,
        entry_id: "entry_1",
        can_manage_gateway: true,
        units: [],
        pairing: makeGatewayPairingPayload({ status: "running", slave: 4 }),
      }),
    );
    await card.updateComplete;
    expect(mustQuery(card, '[data-action="pair-first"]').textContent).toContain("Resume pairing");
    expect(mustQuery(card, ".sh-gw-mgmt-toggle").getAttribute("aria-expanded")).toBe("true");
    // Manual collapse persists while running.
    mustQuery<HTMLButtonElement>(card, ".sh-gw-mgmt-toggle").click();
    await card.updateComplete;
    expect(mustQuery(card, ".sh-gw-mgmt-toggle").getAttribute("aria-expanded")).toBe("false");

    // Non-admin on empty gateway sees calm empty state without admin CTA.
    push(
      makePayload({
        found: true,
        entry_id: "entry_1",
        can_manage_gateway: false,
        units: [],
        pairing: null,
      }),
    );
    await card.updateComplete;
    expect(query(card, '[data-action="pair-first"]')).toBeNull();
    expect(query(card, ".sh-col-units .mv-empty-state")).not.toBeNull();
  });

  it("handles confirm dialog Escape blocking while busy, holdover timer expiry, non-subscribed fallback refreshes, and disconnect cleanup", async () => {
    vi.useFakeTimers();
    try {
      let refreshCount = 0;
      const pendingReboot = createDeferred<{ rebooted: boolean }>();
      const basePayload = makePayload({
        entry_id: "entry_1",
        can_manage_gateway: true,
        units: [makeUnit({ key: "slave_2", name: "Living", slave: 2 })],
      });
      const fallbackHass = makeMockHass({
        callWS: (msg) => {
          if (msg.type === WS_TYPE) {
            refreshCount += 1;
            return Promise.resolve(basePayload);
          }
          if (msg.type === "meltem_ventilation/sync_gateway_time_settings") {
            return Promise.resolve({ dst_rule_supported: true });
          }
          if (msg.type === "meltem_ventilation/reboot_gateway") {
            return pendingReboot.promise;
          }
          return Promise.resolve({ ok: true });
        },
      });

      const card = mountHealthCard({ show_header: true }, fallbackHass);
      await vi.waitFor(() => {
        expect(query(card, ".sh-gw-mgmt-toggle")).not.toBeNull();
      });

      // Expand management panel -> click Pair unit (inside panel) & dispatch non-subscribed pairing events.
      mustQuery<HTMLButtonElement>(card, ".sh-gw-mgmt-toggle").click();
      await card.updateComplete;
      mustQuery<HTMLButtonElement>(card, ".sh-gw-mgmt-pair").click();
      await vi.waitFor(() => {
        expect(query(card, "mv-pairing-dialog")).not.toBeNull();
      });

      const beforeEvents = refreshCount;
      const pairingEl = mustQuery(card, "mv-pairing-dialog");
      pairingEl.dispatchEvent(
        new CustomEvent("mv-pairing-refresh", { bubbles: true, composed: true }),
      );
      pairingEl.dispatchEvent(
        new CustomEvent("mv-pairing-undone", { bubbles: true, composed: true }),
      );
      pairingEl.dispatchEvent(
        new CustomEvent("mv-pairing-completed", {
          detail: { unitKey: "slave_3", slave: 3, name: "Study", reloading: true },
          bubbles: true,
          composed: true,
        }),
      );
      await vi.waitFor(() => {
        expect(refreshCount).toBeGreaterThan(beforeEvents);
      });

      // Advance 10 s holdover timer to cover expiry callback.
      vi.advanceTimersByTime(10_500);
      await card.updateComplete;

      // Non-subscribed Sync timezone triggers fallback refresh.
      const beforeSync = refreshCount;
      mustQuery<HTMLButtonElement>(card, '[data-action="sync-tz"]').click();
      await vi.waitFor(() => {
        expect(refreshCount).toBeGreaterThan(beforeSync);
      });
      await card.updateComplete;

      // Confirm dialog @cancel when idle is allowed; while reboot is busy it is prevented.
      mustQuery<HTMLButtonElement>(card, '[data-action="reboot"]').click();
      await card.updateComplete;
      const confirmDlg = mustQuery<HTMLDialogElement>(card, "dialog.sh-confirm-dialog");
      const idleCancel = new Event("cancel", { cancelable: true });
      confirmDlg.dispatchEvent(idleCancel);
      expect(idleCancel.defaultPrevented).toBe(false);

      // Start reboot (stays pending), then verify @cancel is prevented while busy.
      mustQuery<HTMLButtonElement>(card, '[data-action="confirm-modal"]').click();
      await card.updateComplete;
      const busyCancel = new Event("cancel", { cancelable: true });
      confirmDlg.dispatchEvent(busyCancel);
      expect(busyCancel.defaultPrevented).toBe(true);

      // Resolve reboot -> triggers fallback refresh & closes confirm dialog.
      const beforeRebootDone = refreshCount;
      pendingReboot.resolve({ rebooted: true });
      await vi.waitFor(() => {
        expect(confirmDlg.open).toBe(false);
        expect(refreshCount).toBeGreaterThan(beforeRebootDone);
      });

      // Open confirm dialog and disconnect card to cover disconnectedCallback cleanup.
      mustQuery<HTMLButtonElement>(card, '[data-action="reboot"]').click();
      await card.updateComplete;
      expect(confirmDlg.open).toBe(true);
      card.remove();
      expect(confirmDlg.open).toBe(false);

      // Clock synced chip renders ok tone when attention overall vs subtle when healthy; entry_id=null & unbind reloading=false.
      const { hass: attnHass, push: pushAttn } = makeSubHass(
        makePayload({
          entry_id: null,
          can_manage_gateway: true,
          gateway: makeSystemHealthGateway({
            clock_status: "synced",
            free_slot_count: Number.NaN,
            max_units: 0,
            consecutive_timeouts: 2,
          }),
          units: [makeUnit({ key: "slave_2", name: "Living", slave: 2 })],
        }),
        {
          callWS: async (msg) => {
            if (msg.type === "meltem_ventilation/sync_gateway_time_settings") {
              return { dst_rule_supported: true };
            }
            if (msg.type === "meltem_ventilation/unbind_unit") {
              return { slave: 2, removed_from_ha: false, reloading: false };
            }
            return { rebooted: true };
          },
        },
      );
      window.localStorage.clear();
      const attnCard = mountHealthCard({ show_header: true }, attnHass);
      await vi.waitFor(() => {
        expect(query(attnCard, ".sh-gw-mgmt-toggle")).not.toBeNull();
      });
      expect(mustQuery(attnCard, ".sh-gateway-head-badges").textContent).toContain("Clock synced");
      mustQuery<HTMLButtonElement>(attnCard, ".sh-gw-mgmt-toggle").click();
      await attnCard.updateComplete;
      mustQuery<HTMLButtonElement>(attnCard, '[data-action="sync-tz"]').click();
      await attnCard.updateComplete;
      await Promise.resolve();
      await attnCard.updateComplete;
      mustQuery<HTMLButtonElement>(attnCard, ".sh-unit-summary").click();
      await attnCard.updateComplete;
      mustQuery<HTMLButtonElement>(attnCard, '[data-action="unbind"]').click();
      await attnCard.updateComplete;
      mustQuery<HTMLButtonElement>(attnCard, '[data-action="confirm-modal"]').click();
      await vi.waitFor(() => {
        expect(mustQuery<HTMLDialogElement>(attnCard, "dialog.sh-confirm-dialog").open).toBe(false);
      });
      // Healthy synced clock chip renders subtle tone.
      pushAttn(
        makePayload({
          entry_id: null,
          can_manage_gateway: true,
          gateway: makeSystemHealthGateway({ clock_status: "synced" }),
          units: [makeUnit({ key: "slave_2", name: "Living", slave: 2 })],
        }),
      );
      await attnCard.updateComplete;
      attnCard.remove();

      // Disconnect mid-flight on sync-tz (resolve + reject) and reboot/unbind (resolve + reject).
      const syncOkDef = createDeferred<{ dst_rule_supported: boolean }>();
      const syncErrDef = createDeferred<{ dst_rule_supported: boolean }>();
      const rebootErrDef = createDeferred<unknown>();
      const unbindOkDef = createDeferred<{ reloading: boolean }>();
      let syncIdx = 0;
      window.localStorage.clear();
      const midCard1 = mountHealthCard(
        { show_header: true },
        makeSubHass(basePayload, {
          callWS: (msg) => {
            if (msg.type === "meltem_ventilation/sync_gateway_time_settings") {
              syncIdx += 1;
              return syncIdx === 1 ? syncOkDef.promise : syncErrDef.promise;
            }
            if (msg.type === "meltem_ventilation/reboot_gateway") return rebootErrDef.promise;
            if (msg.type === "meltem_ventilation/unbind_unit") return unbindOkDef.promise;
            return Promise.resolve({ ok: true });
          },
        }).hass,
      );
      await vi.waitFor(() => {
        expect(query(midCard1, ".sh-gw-mgmt-toggle")).not.toBeNull();
      });
      mustQuery<HTMLButtonElement>(midCard1, ".sh-gw-mgmt-toggle").click();
      await midCard1.updateComplete;
      mustQuery<HTMLButtonElement>(midCard1, '[data-action="sync-tz"]').click();
      midCard1.remove();
      syncOkDef.resolve({ dst_rule_supported: true });

      window.localStorage.clear();
      const midCard2 = mountHealthCard(
        { show_header: true },
        makeSubHass(basePayload, {
          callWS: () => syncErrDef.promise,
        }).hass,
      );
      await vi.waitFor(() => {
        expect(query(midCard2, ".sh-gw-mgmt-toggle")).not.toBeNull();
      });
      mustQuery<HTMLButtonElement>(midCard2, ".sh-gw-mgmt-toggle").click();
      await midCard2.updateComplete;
      mustQuery<HTMLButtonElement>(midCard2, '[data-action="sync-tz"]').click();
      midCard2.remove();
      syncErrDef.reject(new Error("late sync"));

      window.localStorage.clear();
      const midCard3 = mountHealthCard(
        { show_header: true },
        makeSubHass(basePayload, {
          callWS: (msg) =>
            msg.type === "meltem_ventilation/reboot_gateway"
              ? rebootErrDef.promise
              : unbindOkDef.promise,
        }).hass,
      );
      await vi.waitFor(() => {
        expect(query(midCard3, ".sh-gw-mgmt-toggle")).not.toBeNull();
      });
      mustQuery<HTMLButtonElement>(midCard3, ".sh-gw-mgmt-toggle").click();
      await midCard3.updateComplete;
      mustQuery<HTMLButtonElement>(midCard3, '[data-action="reboot"]').click();
      await midCard3.updateComplete;
      mustQuery<HTMLButtonElement>(midCard3, '[data-action="confirm-modal"]').click();
      midCard3.remove();
      rebootErrDef.reject(new Error("late reboot"));

      const midCard4 = mountHealthCard(
        { show_header: true },
        makeSubHass(basePayload, {
          callWS: () => unbindOkDef.promise,
        }).hass,
      );
      await vi.waitFor(() => {
        expect(query(midCard4, ".sh-unit-summary")).not.toBeNull();
      });
      mustQuery<HTMLButtonElement>(midCard4, ".sh-unit-summary").click();
      await midCard4.updateComplete;
      mustQuery<HTMLButtonElement>(midCard4, '[data-action="unbind"]').click();
      await midCard4.updateComplete;
      mustQuery<HTMLButtonElement>(midCard4, '[data-action="confirm-modal"]').click();
      midCard4.remove();
      unbindOkDef.resolve({ reloading: true });
      await Promise.resolve();
      await Promise.resolve();
    } finally {
      vi.useRealTimers();
    }
  });

  it("renders unit data-health chip as clickable with entity and calm non-clickable badge without entity", async () => {
    const payload = makePayload({
      units: [
        makeUnit({
          key: "slave_2",
          name: "Entity Enabled",
          data_health_stale: false,
          last_successful_update: null,
          entities: {
            data_health: "binary_sensor.enabled_health",
          },
        }),
        makeUnit({
          key: "slave_3",
          name: "Fresh No Entity",
          slave: 3,
          data_health_stale: false,
          last_successful_update: null,
          entities: {},
        }),
        makeUnit({
          key: "slave_4",
          name: "Stale No Entity",
          slave: 4,
          data_health_stale: true,
          last_successful_update: null,
          entities: {},
        }),
        makeUnit({
          key: "slave_5",
          name: "Unknown No Entity",
          slave: 5,
          data_health_stale: null,
          last_successful_update: null,
          entities: {},
        }),
      ],
    });

    const card = mountHealthCard({ show_header: true });
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    card.hass = makeMockHass({ callWS: async () => payload });

    await vi.waitFor(() => {
      expect(queryAll(card, ".sh-unit-summary")).toHaveLength(4);
    });

    // Expand all collapsed units (Stale No Entity auto-expands at index 0).
    for (const summary of queryAll<HTMLButtonElement>(card, ".sh-unit-summary")) {
      if (summary.getAttribute("aria-expanded") !== "true") {
        summary.click();
      }
    }
    await card.updateComplete;

    // 1. Enabled entity -> clickable button opening More-Info.
    const enabledPanel = mustQuery(card, "#sh-unit-panel-slave_2");
    const enabledBtn = mustQuery<HTMLButtonElement>(enabledPanel, ".sh-chip-row button.mv-chip");
    expect(enabledBtn.textContent?.trim()).toBe("Data fresh");
    enabledBtn.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["binary_sensor.enabled_health"]);
    moreInfo.clear();

    // 2. Disabled entity with data_health_stale=false -> calm non-clickable <span> chip.
    const freshPanel = mustQuery(card, "#sh-unit-panel-slave_3");
    const freshChip = mustQuery(freshPanel, ".sh-chip-row span.mv-chip");
    expect(freshChip.textContent?.trim()).toBe("Data fresh");
    expect(freshChip.classList.contains("is-warn")).toBe(false);
    expect(query(freshPanel, ".sh-chip-row button")).toBeNull();

    // 3. Disabled entity with data_health_stale=true -> warn non-clickable <span> chip.
    const stalePanel = mustQuery(card, "#sh-unit-panel-slave_4");
    const staleChip = mustQuery(stalePanel, ".sh-chip-row span.mv-chip");
    expect(staleChip.textContent?.trim()).toBe("Data stale");
    expect(staleChip.classList.contains("is-warn")).toBe(true);
    expect(query(stalePanel, ".sh-chip-row button")).toBeNull();

    // 4. Disabled entity with data_health_stale=null -> data-health chip omitted.
    const unknownPanel = mustQuery(card, "#sh-unit-panel-slave_5");
    expect(query(unknownPanel, ".sh-chip-row")).toBeNull();
  });

  it("renders calm gateway-outage cascade suppression, collapsed all-stale read groups, localized errors, and technical details disclosure", async () => {
    const allStaleGroups = ["flow", "flow_control", "status", "temperature"].map((group) =>
      makeReadGroup({
        group,
        stale: true,
        consecutive_failures: 3,
        last_successful_read: "2026-12-22T19:40:00Z",
        last_error: "Lost the Meltem gateway on /dev/ttyUSB0",
      }),
    );

    // 1. Admin view during gateway outage: localized gateway cause + collapsed technical details,
    // muted unit cascade, suppressed unit callout & redundant chips, collapsed all-stale read groups.
    const adminCard = mountHealthCard(
      { show_header: true, language: "de" },
      makeMockHass({
        language: "de",
        callWS: async () =>
          makePayload({
            language: "de",
            gateway: makeSystemHealthGateway({
              connected: false,
              connection_type: "serial",
              configured_unit_count: 2,
              available_unit_count: 0,
              request_success_rate: 0,
              last_job_error: "Could not open /dev/ttyUSB0: No such file or directory",
              last_job_error_kind: "serial_open",
            }),
            units: [
              makeUnit({
                key: "slave_2",
                name: "Wohnzimmer",
                available: false,
                connectivity: false,
                data_health_stale: true,
                last_room_error: "Could not open /dev/ttyUSB0: No such file or directory",
                last_room_error_kind: "serial_open",
                read_groups: allStaleGroups,
                entities: {
                  connectivity: "binary_sensor.living_conn",
                  data_health: "binary_sensor.living_health",
                  last_successful_update: "sensor.living_last_ok",
                },
              }),
            ],
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(query(adminCard, ".sh-unit-summary")).not.toBeNull();
    });

    // Gateway callout shows German localized summary; raw technical detail is collapsed by default.
    const gwCallout = mustQuery(adminCard, ".sh-col-gateway .mv-alert-row.sh-callout");
    expect(gwCallout.textContent).toContain(
      "Serielle Schnittstelle des Meltem-Gateways nicht erreichbar",
    );
    expect(query(adminCard, ".sh-tech-detail")).toBeNull();

    const techToggle = mustQuery<HTMLButtonElement>(adminCard, ".sh-col-gateway .sh-tech-toggle");
    // Technical details toggle and panel live outside the atomic role="status" live region.
    expect(techToggle.closest('[role="status"]')).toBeNull();
    expect(techToggle.textContent).toContain("Technische Details");
    expect(techToggle.getAttribute("aria-expanded")).toBe("false");
    expect(techToggle.hasAttribute("aria-controls")).toBe(false);
    techToggle.click();
    await adminCard.updateComplete;

    expect(techToggle.getAttribute("aria-expanded")).toBe("true");
    expect(techToggle.getAttribute("aria-controls")).toBe("sh-tech-detail-gateway");
    expect(techToggle.textContent).toContain("Technische Details ausblenden");
    const techDetail = mustQuery(adminCard, "#sh-tech-detail-gateway");
    expect(techDetail.closest('[role="status"]')).toBeNull();
    expect(techDetail.textContent).toContain("Could not open /dev/ttyUSB0");
    techToggle.click();
    await adminCard.updateComplete;
    expect(query(adminCard, "#sh-tech-detail-gateway")).toBeNull();

    // Unit row is calm/muted during gateway outage (no red dot / no red Offline chip).
    const unitSummary = mustQuery(adminCard, ".sh-unit-summary");
    expect(query(unitSummary, ".sh-dot.muted")).not.toBeNull();
    const statusChip = mustQuery(unitSummary, ".sh-unit-right .mv-chip");
    expect(statusChip.textContent?.trim()).toBe("Offline");
    expect(statusChip.classList.contains("is-error")).toBe(false);

    // Expanded unit suppresses duplicate gateway error callout, redundant Getrennt & Daten veraltet chips.
    const unitPanel = mustQuery(adminCard, "#sh-unit-panel-slave_2");
    expect(query(unitPanel, ".sh-callout")).toBeNull();
    const telemetryTexts = queryAll(unitPanel, ".sh-chip-row .mv-chip").map((el) =>
      el.textContent?.trim(),
    );
    expect(telemetryTexts).toEqual(["Aktualisiert vor 10\u00a0s"]);

    // All-stale read groups collapse behind a calm summary chip + Details anzeigen (4) toggle.
    expect(queryAll(unitPanel, ".sh-group-row")).toHaveLength(0);
    const groupSummaryChip = mustQuery(unitPanel, ".sh-groups-head-right .mv-chip");
    expect(groupSummaryChip.textContent?.trim()).toBe(
      "Alle 4 Lesegruppen veraltet (Gateway getrennt)",
    );
    expect(groupSummaryChip.classList.contains("is-warn")).toBe(false);

    const groupToggle = mustQuery<HTMLButtonElement>(unitPanel, ".sh-groups-toggle");
    expect(groupToggle.textContent).toContain("Details anzeigen (4)");
    expect(groupToggle.getAttribute("aria-expanded")).toBe("false");
    groupToggle.click();
    await adminCard.updateComplete;

    expect(groupToggle.textContent).toContain("Details ausblenden");
    expect(groupToggle.getAttribute("aria-expanded")).toBe("true");
    expect(queryAll(unitPanel, ".sh-group-row")).toHaveLength(4);
    // Group rows keep failure count but omit raw duplicate gateway error string.
    const groupMetaText = mustQuery(unitPanel, ".sh-group-meta").textContent?.trim();
    expect(groupMetaText).toBe("3 Fehler");
    adminCard.remove();

    // 2. Non-admin view + single offline unit when gateway IS connected:
    // localized cause without raw technical detail toggle, single unit stays error-toned,
    // all-stale summary uses non-gateway copy with warn tone.
    const nonAdminCard = mountHealthCard(
      { show_header: true, language: "en" },
      makeMockHass({
        language: "en",
        callWS: async () =>
          makePayload({
            language: "en",
            can_manage_gateway: false,
            integration_url: null,
            repairs_url: null,
            issue_report_url: null,
            self_test: null,
            pairing: null,
            gateway: makeSystemHealthGateway({
              connected: true,
              available_unit_count: 1,
              configured_unit_count: 2,
              last_job_error: null,
              last_job_error_kind: "unit_timeout",
            }),
            units: [
              makeUnit({
                key: "slave_3",
                name: "Bathroom",
                available: false,
                connectivity: false,
                data_health_stale: true,
                last_room_error: null,
                last_room_error_kind: "unit_timeout",
                read_groups: [
                  makeReadGroup({ group: "flow", stale: true, consecutive_failures: 3 }),
                  makeReadGroup({ group: "status", stale: true, consecutive_failures: 3 }),
                ],
                entities: {
                  connectivity: "binary_sensor.bath_conn",
                  data_health: "binary_sensor.bath_health",
                },
              }),
            ],
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(query(nonAdminCard, ".sh-unit-summary")).not.toBeNull();
    });

    expect(
      mustQuery(nonAdminCard, ".sh-col-gateway .mv-alert-row.sh-callout").textContent,
    ).toContain("One or more ventilation units are not responding");
    expect(query(nonAdminCard, ".sh-tech-toggle")).toBeNull();

    const bathSummary = mustQuery(nonAdminCard, ".sh-unit-summary");
    expect(query(bathSummary, ".sh-dot.offline")).not.toBeNull();
    expect(query(bathSummary, ".sh-unit-right .mv-chip.is-error")).not.toBeNull();

    const bathPanel = mustQuery(nonAdminCard, "#sh-unit-panel-slave_3");
    expect(mustQuery(bathPanel, ".mv-alert-row.sh-callout").textContent).toContain(
      "This unit is not responding",
    );
    // Single offline unit keeps Disconnected chip but suppresses redundant Data stale chip.
    const bathChips = queryAll(bathPanel, ".sh-chip-row .mv-chip").map((el) =>
      el.textContent?.trim(),
    );
    expect(bathChips).toContain("Disconnected");
    expect(bathChips).not.toContain("Data stale");

    const bathGroupSummary = mustQuery(bathPanel, ".sh-groups-head-right .mv-chip");
    expect(bathGroupSummary.textContent?.trim()).toBe("All 2 read groups stale");
    expect(bathGroupSummary.classList.contains("is-warn")).toBe(true);
    expect(queryAll(bathPanel, ".sh-group-row")).toHaveLength(0);
    nonAdminCard.remove();

    // Singular 1-group unit uses natural singular grammar in both gateway-offline and connected states.
    const singleGroupOfflineCard = mountHealthCard(
      { show_header: true, language: "de" },
      makeMockHass({
        language: "de",
        callWS: async () =>
          makePayload({
            language: "de",
            gateway: makeSystemHealthGateway({ connected: false }),
            units: [
              makeUnit({
                key: "slave_2",
                name: "Wohnzimmer",
                available: false,
                connectivity: false,
                read_groups: [
                  makeReadGroup({ group: "flow", stale: true, consecutive_failures: 2 }),
                ],
              }),
            ],
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(query(singleGroupOfflineCard, "#sh-unit-panel-slave_2")).not.toBeNull();
    });
    expect(
      mustQuery(singleGroupOfflineCard, ".sh-groups-head-right .mv-chip").textContent?.trim(),
    ).toBe("1 Lesegruppe veraltet (Gateway getrennt)");
    singleGroupOfflineCard.remove();

    const singleGroupConnectedCard = mountHealthCard(
      { show_header: true, language: "en" },
      makeMockHass({
        language: "en",
        callWS: async () =>
          makePayload({
            language: "en",
            gateway: makeSystemHealthGateway({ connected: true }),
            units: [
              makeUnit({
                key: "slave_3",
                name: "Bathroom",
                available: false,
                connectivity: false,
                read_groups: [
                  makeReadGroup({ group: "flow", stale: true, consecutive_failures: 2 }),
                ],
              }),
            ],
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(query(singleGroupConnectedCard, "#sh-unit-panel-slave_3")).not.toBeNull();
    });
    expect(
      mustQuery(singleGroupConnectedCard, ".sh-groups-head-right .mv-chip").textContent?.trim(),
    ).toBe("1 read group stale");
    singleGroupConnectedCard.remove();

    // All-retrying read groups (stale: false, transient failures) render individually with Retrying badges
    // instead of collapsing under a misleading "All N read groups stale" summary.
    const retryingCard = mountHealthCard(
      { show_header: true, language: "en" },
      makeMockHass({
        language: "en",
        callWS: async () =>
          makePayload({
            language: "en",
            gateway: makeSystemHealthGateway({ connected: true }),
            units: [
              makeUnit({
                key: "slave_4",
                name: "Study",
                available: true,
                connectivity: true,
                data_health_stale: false,
                read_groups: [
                  makeReadGroup({
                    group: "flow",
                    stale: false,
                    consecutive_failures: 1,
                    last_successful_read: "2026-12-22T19:59:50Z",
                  }),
                  makeReadGroup({
                    group: "status",
                    stale: false,
                    consecutive_failures: 2,
                    last_successful_read: "2026-12-22T19:59:45Z",
                  }),
                ],
              }),
            ],
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(query(retryingCard, ".sh-unit-summary")).not.toBeNull();
    });
    mustQuery<HTMLButtonElement>(retryingCard, ".sh-unit-summary").click();
    await retryingCard.updateComplete;
    const studyPanel = mustQuery(retryingCard, "#sh-unit-panel-slave_4");
    const studySummary = mustQuery(
      studyPanel,
      ".sh-groups-head-right .mv-chip",
    ).textContent?.trim();
    expect(studySummary).not.toContain("stale");
    const retryingRows = queryAll(studyPanel, ".sh-group-row");
    expect(retryingRows).toHaveLength(2);
    for (const row of retryingRows) {
      expect(row.textContent).toContain("Retrying");
    }
    retryingCard.remove();

    // Offline units collapse ALL read groups even with mixed stale + waiting + fresh groups,
    // and suppress per-group raw timeout strings when expanded.
    const mixedOfflineCard = mountHealthCard(
      { show_header: true, language: "en" },
      makeMockHass({
        language: "en",
        callWS: async () =>
          makePayload({
            language: "en",
            gateway: makeSystemHealthGateway({ connected: true }),
            units: [
              makeUnit({
                key: "slave_5",
                name: "Guest",
                available: false,
                connectivity: false,
                data_health_stale: true,
                last_room_error: "No answer from slave 5 (41000)",
                last_room_error_kind: "unit_timeout",
                read_groups: [
                  makeReadGroup({
                    group: "flow",
                    stale: true,
                    consecutive_failures: 3,
                    last_error: "No answer from slave 5 (41004)",
                  }),
                  makeReadGroup({
                    group: "status",
                    stale: true,
                    consecutive_failures: 3,
                    last_error: "No answer from slave 5 (41010)",
                  }),
                  makeReadGroup({
                    group: "filter",
                    stale: false,
                    consecutive_failures: 0,
                    last_error: null,
                  }),
                  makeReadGroup({
                    group: "fan_hours",
                    stale: null,
                    consecutive_failures: 0,
                    last_successful_read: null,
                    last_attempt: null,
                    last_error: null,
                  }),
                ],
              }),
              makeUnit({
                key: "slave_6",
                name: "Hall",
                slave: 6,
                available: false,
                connectivity: false,
                data_health_stale: false,
                read_groups: [
                  makeReadGroup({ group: "flow", stale: true, consecutive_failures: 3 }),
                  makeReadGroup({ group: "filter", stale: false, consecutive_failures: 0 }),
                ],
              }),
              makeUnit({
                key: "slave_7",
                name: "Attic",
                slave: 7,
                available: false,
                connectivity: false,
                data_health_stale: false,
                read_groups: [
                  makeReadGroup({ group: "flow", stale: false, consecutive_failures: 0 }),
                  makeReadGroup({ group: "filter", stale: false, consecutive_failures: 0 }),
                ],
              }),
              makeUnit({
                key: "slave_8",
                name: "Kitchen",
                slave: 8,
                available: true,
                connectivity: true,
                data_health_stale: true,
                last_room_error: "No answer from slave 8",
                last_room_error_kind: "unit_timeout",
                read_groups: [
                  makeReadGroup({
                    group: "flow",
                    stale: true,
                    consecutive_failures: 3,
                    last_error: "Register 41020 CRC mismatch",
                  }),
                  makeReadGroup({ group: "status", stale: false, consecutive_failures: 0 }),
                ],
              }),
            ],
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(query(mixedOfflineCard, "#sh-unit-panel-slave_5")).not.toBeNull();
    });

    // slave_5: 2 stale + 1 fresh + 1 waiting -> collapsed under "Unit offline · 2 stale".
    const guestPanel = mustQuery(mixedOfflineCard, "#sh-unit-panel-slave_5");
    expect(queryAll(guestPanel, ".sh-group-row")).toHaveLength(0);
    expect(mustQuery(guestPanel, ".sh-groups-head-right .mv-chip").textContent?.trim()).toBe(
      "Unit offline · 2 stale",
    );
    mustQuery<HTMLButtonElement>(guestPanel, ".sh-groups-toggle").click();
    await mixedOfflineCard.updateComplete;
    expect(queryAll(guestPanel, ".sh-group-row")).toHaveLength(4);
    expect(guestPanel.textContent).not.toContain("41004");
    expect(guestPanel.textContent).not.toContain("41010");

    // slave_6: 1 stale + 1 fresh -> collapsed under "Unit offline · 1 stale".
    const hallPanel = mustQuery(mixedOfflineCard, "#sh-unit-panel-slave_6");
    expect(queryAll(hallPanel, ".sh-group-row")).toHaveLength(0);
    expect(mustQuery(hallPanel, ".sh-groups-head-right .mv-chip").textContent?.trim()).toBe(
      "Unit offline · 1 stale",
    );

    // slave_7: freshly offline (0 stale, 2 fresh) -> collapsed under "Unit offline · 2/2 fresh".
    const atticPanel = mustQuery(mixedOfflineCard, "#sh-unit-panel-slave_7");
    expect(queryAll(atticPanel, ".sh-group-row")).toHaveLength(0);
    expect(mustQuery(atticPanel, ".sh-groups-head-right .mv-chip").textContent?.trim()).toBe(
      "Unit offline · 2/2 fresh",
    );

    // slave_8: online unit with 1 isolated failing read group keeps problem group expanded with unique error!
    const kitchenPanel = mustQuery(mixedOfflineCard, "#sh-unit-panel-slave_8");
    expect(queryAll(kitchenPanel, ".sh-group-row")).toHaveLength(2);
    expect(kitchenPanel.textContent).toContain("Register 41020 CRC mismatch");
    mixedOfflineCard.remove();

    // Gateway offline with mixed groups (stale + fresh, single stale + fresh, freshly disconnected 0 stale):
    const gwMixedCard = mountHealthCard(
      { show_header: true, language: "de" },
      makeMockHass({
        language: "de",
        callWS: async () =>
          makePayload({
            language: "de",
            gateway: makeSystemHealthGateway({ connected: false }),
            units: [
              makeUnit({
                key: "slave_2",
                name: "Wohnzimmer",
                available: false,
                connectivity: false,
                read_groups: [
                  makeReadGroup({ group: "flow", stale: true, consecutive_failures: 3 }),
                  makeReadGroup({ group: "status", stale: true, consecutive_failures: 3 }),
                  makeReadGroup({ group: "filter", stale: false, consecutive_failures: 0 }),
                ],
              }),
              makeUnit({
                key: "slave_3",
                name: "Bad",
                slave: 3,
                available: false,
                connectivity: false,
                read_groups: [
                  makeReadGroup({ group: "flow", stale: true, consecutive_failures: 3 }),
                  makeReadGroup({ group: "filter", stale: false, consecutive_failures: 0 }),
                ],
              }),
              makeUnit({
                key: "slave_4",
                name: "Büro",
                slave: 4,
                available: true,
                connectivity: true,
                read_groups: [
                  makeReadGroup({ group: "flow", stale: false, consecutive_failures: 0 }),
                  makeReadGroup({ group: "filter", stale: false, consecutive_failures: 0 }),
                ],
              }),
            ],
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(query(gwMixedCard, "#sh-unit-panel-slave_2")).not.toBeNull();
    });
    // Expand slave_4 manually (still available=true in split-brain payload).
    const gwSummaries = queryAll<HTMLButtonElement>(gwMixedCard, ".sh-unit-summary");
    for (const btn of gwSummaries) {
      if (btn.getAttribute("aria-expanded") !== "true") btn.click();
    }
    await gwMixedCard.updateComplete;

    expect(
      mustQuery(
        gwMixedCard,
        "#sh-unit-panel-slave_2 .sh-groups-head-right .mv-chip",
      ).textContent?.trim(),
    ).toBe("Gateway getrennt · 2 veraltet");
    expect(queryAll(gwMixedCard, "#sh-unit-panel-slave_2 .sh-group-row")).toHaveLength(0);

    expect(
      mustQuery(
        gwMixedCard,
        "#sh-unit-panel-slave_3 .sh-groups-head-right .mv-chip",
      ).textContent?.trim(),
    ).toBe("Gateway getrennt · 1 veraltet");
    expect(queryAll(gwMixedCard, "#sh-unit-panel-slave_3 .sh-group-row")).toHaveLength(0);

    expect(
      mustQuery(
        gwMixedCard,
        "#sh-unit-panel-slave_4 .sh-groups-head-right .mv-chip",
      ).textContent?.trim(),
    ).toBe("Gateway getrennt · 2/2 aktuell");
    expect(queryAll(gwMixedCard, "#sh-unit-panel-slave_4 .sh-group-row")).toHaveLength(0);
    gwMixedCard.remove();
  });

  it("renders calm startup initializing state for header, Units online KPI, unit dots, and collapsed read groups", async () => {
    const initUnitA = makeUnit({
      key: "slave_2",
      name: "Wohnzimmer",
      slave: 2,
      available: false,
      initializing: true,
      connectivity: null,
      data_health_stale: null,
      read_groups: [
        makeReadGroup({
          group: "flow",
          stale: null,
          consecutive_failures: 0,
          last_error: "Warmup",
        }),
        makeReadGroup({ group: "status", stale: null, consecutive_failures: 0, last_error: null }),
      ],
    });
    const initUnitB = makeUnit({
      key: "slave_3",
      name: "Bad",
      slave: 3,
      available: false,
      initializing: true,
      connectivity: null,
      data_health_stale: null,
      read_groups: [makeReadGroup({ group: "flow", stale: null, consecutive_failures: 0 })],
    });
    const okUnit = makeUnit({
      key: "slave_4",
      name: "Büro",
      slave: 4,
      available: true,
      initializing: false,
      connectivity: true,
    });
    const offlineUnit = makeUnit({
      key: "slave_5",
      name: "Küche",
      slave: 5,
      available: false,
      initializing: false,
      connectivity: false,
    });

    const { hass, push } = makeSubHass(
      makePayload({
        language: "de",
        gateway: makeSystemHealthGateway({
          connected: true,
          initializing: true,
          configured_unit_count: 3,
          available_unit_count: 1,
          reported_device_count: null,
        }),
        units: [okUnit, initUnitA, initUnitB],
      }),
    );
    const card = mountHealthCard({ show_header: true, language: "de" }, hass);
    await vi.waitFor(() => {
      expect(query(card, ".sh-kpi-grid")).not.toBeNull();
    });

    // Header badge: calm info "Initialisiert…" with progress-clock icon (NOT warn).
    const headerChip = mustQuery(card, ".mv-card-header .mv-chip");
    expect(headerChip.classList.contains("is-info")).toBe(true);
    expect(headerChip.classList.contains("is-warn")).toBe(false);
    expect(headerChip.textContent).toContain("Initialisiert…");
    expect(mustQuery(headerChip, "ha-icon").getAttribute("icon")).toBe("mdi:progress-clock");

    // Units online KPI tile stays calm muted (NOT amber is-warn).
    const kpiTiles = queryAll(card, ".sh-kpi-grid .mv-kpi-tile");
    expect(kpiTiles[0].textContent).toContain("1/3");
    expect(kpiTiles[0].classList.contains("is-warn")).toBe(false);
    expect(query(kpiTiles[0], ".sh-kpi-dot")).toBeNull();

    // Initializing units render calm .sh-dot.initializing + neutral "Initialisiert…" chip and are NOT auto-expanded.
    const summaries = queryAll<HTMLButtonElement>(card, ".sh-unit-summary");
    const wohnzimmerSummary = summaries.find((s) => s.textContent?.includes("Wohnzimmer"));
    expect(wohnzimmerSummary).toBeDefined();
    expect(wohnzimmerSummary?.getAttribute("aria-expanded")).toBe("false");
    expect(query(wohnzimmerSummary as Element, ".sh-dot.initializing")).not.toBeNull();
    const statusChip = mustQuery(wohnzimmerSummary as Element, ".sh-unit-right .mv-chip");
    expect(statusChip.textContent?.trim()).toBe("Initialisiert…");
    expect(statusChip.classList.contains("is-error")).toBe(false);

    // Expanding initializing unit shows collapsed read groups ("Initialisiert · 2 wartend") + Show details (2).
    wohnzimmerSummary?.click();
    await card.updateComplete;
    const rgSummaryA = mustQuery(card, "#sh-unit-panel-slave_2 .sh-groups-head-right .mv-chip");
    expect(rgSummaryA.textContent?.trim()).toBe("Initialisiert · 2 wartend");
    expect(rgSummaryA.classList.contains("is-warn")).toBe(false);
    expect(queryAll(card, "#sh-unit-panel-slave_2 .sh-group-row")).toHaveLength(0);
    const detailsBtn = mustQuery<HTMLButtonElement>(
      card,
      "#sh-unit-panel-slave_2 .sh-groups-toggle",
    );
    expect(detailsBtn.textContent).toContain("Details anzeigen (2)");

    // Expanding details reveals rows while suppressing redundant raw group errors.
    detailsBtn.click();
    await card.updateComplete;
    expect(queryAll(card, "#sh-unit-panel-slave_2 .sh-group-row")).toHaveLength(2);
    expect(mustQuery(card, "#sh-unit-panel-slave_2").textContent).not.toContain("Warmup");

    // Singular waiting read group uses read_groups_initializing_one ("Initialisiert · 1 wartend").
    const badSummary = queryAll<HTMLButtonElement>(card, ".sh-unit-summary").find((s) =>
      s.textContent?.includes("Bad"),
    );
    badSummary?.click();
    await card.updateComplete;
    expect(
      mustQuery(card, "#sh-unit-panel-slave_3 .sh-groups-head-right .mv-chip").textContent?.trim(),
    ).toBe("Initialisiert · 1 wartend");

    // Mixed initializing + 1 genuinely offline unit escalates header AND Units online KPI tile to warn.
    push(
      makePayload({
        language: "en",
        gateway: makeSystemHealthGateway({
          connected: true,
          initializing: true,
          configured_unit_count: 3,
          available_unit_count: 1,
          reported_device_count: null,
        }),
        units: [okUnit, initUnitA, offlineUnit],
      }),
    );
    card.setConfig({ show_header: true, language: "en" });
    await card.updateComplete;
    expect(mustQuery(card, ".mv-card-header .mv-chip.is-warn").textContent).toContain(
      "Attention needed",
    );
    expect(queryAll(card, ".sh-kpi-grid .mv-kpi-tile")[0].classList.contains("is-warn")).toBe(true);

    // Gateway disconnect overrides initializing across header and read-group summary.
    push(
      makePayload({
        language: "en",
        gateway: makeSystemHealthGateway({
          connected: false,
          initializing: true,
          configured_unit_count: 2,
          available_unit_count: 0,
        }),
        units: [initUnitA, initUnitB],
      }),
    );
    await card.updateComplete;
    expect(mustQuery(card, ".mv-card-header .mv-chip.is-error").textContent).toContain(
      "Gateway offline",
    );
    expect(
      mustQuery(card, "#sh-unit-panel-slave_2 .sh-groups-head-right .mv-chip").textContent?.trim(),
    ).toContain("Gateway offline");

    // Sub-backoff startup timeouts & early low success rate stay calmly "Initializing…".
    push(
      makePayload({
        language: "en",
        gateway: makeSystemHealthGateway({
          connected: true,
          initializing: true,
          backoff_seconds: null,
          consecutive_timeouts: 1,
          request_success_rate: 50,
          configured_unit_count: 2,
          available_unit_count: 1,
          reported_device_count: null,
        }),
        units: [
          makeUnit({ key: "slave_2", name: "Living", available: true, initializing: false }),
          initUnitB,
        ],
      }),
    );
    await card.updateComplete;
    expect(mustQuery(card, ".mv-card-header .mv-chip.is-info").textContent).toContain(
      "Initializing…",
    );

    // Gateway disconnect forces unit row out of "Initializing…" even with initializing=true.
    push(
      makePayload({
        language: "en",
        gateway: makeSystemHealthGateway({
          connected: false,
          initializing: true,
          configured_unit_count: 1,
          available_unit_count: 0,
        }),
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living",
            available: false,
            initializing: true,
            connectivity: true,
          }),
        ],
      }),
    );
    await card.updateComplete;
    expect(mustQuery(card, ".sh-unit-right .mv-chip").textContent?.trim()).toBe("Offline");
    card.remove();
  });

  it("clears reload holdover when the 10 s timer expires and restores focus when dismissing a confirm-modal error", async () => {
    vi.useFakeTimers();
    try {
      const payload = makePayload({
        can_manage_gateway: true,
        units: [makeUnit({ key: "slave_2", name: "Living", slave: 2 })],
      });
      let failReboot = true;
      const { hass, push } = makeSubHass(payload, {
        callWS: async (msg) => {
          if (msg.type === "meltem_ventilation/reboot_gateway") {
            if (failReboot) {
              failReboot = false;
              throw new Error("Gateway busy");
            }
            return { ok: true };
          }
          return { ok: true };
        },
      });
      const card = mountHealthCard({ show_header: true }, hass);
      await vi.advanceTimersByTimeAsync(0);
      await card.updateComplete;

      mustQuery<HTMLButtonElement>(card, ".sh-gw-mgmt-toggle").click();
      await card.updateComplete;
      mustQuery<HTMLButtonElement>(card, '[data-action="reboot"]').click();
      await card.updateComplete;

      // 1. Trigger a reboot error inside the confirm dialog, focus its dismiss button, and dismiss.
      mustQuery<HTMLButtonElement>(card, '[data-action="confirm-modal"]').click();
      await Promise.resolve();
      await Promise.resolve();
      await card.updateComplete;
      const dismissBtn = mustQuery<HTMLButtonElement>(card, ".sh-dialog-error .mv-retry-btn");
      dismissBtn.focus();
      dismissBtn.click();
      await card.updateComplete;
      expect(query(card, ".sh-dialog-error .mv-retry-btn")).toBeNull();

      // 1b. Clicking cancel when dialog.open is already false still clears modal state cleanly.
      const dialogEl = mustQuery<HTMLDialogElement>(card, "dialog.sh-confirm-dialog");
      dialogEl.removeAttribute("open");
      mustQuery<HTMLButtonElement>(card, ".sh-dialog-cancel").click();
      await card.updateComplete;
      expect(query(card, ".sh-dialog-cancel")).toBeNull();

      // Re-open reboot confirm modal for holdover check.
      mustQuery<HTMLButtonElement>(card, '[data-action="reboot"]').click();
      await card.updateComplete;

      // 2. Confirm reboot -> arms reload holdover -> push missing payload -> advance past 10 s timer.
      mustQuery<HTMLButtonElement>(card, '[data-action="confirm-modal"]').click();
      await Promise.resolve();
      await Promise.resolve();
      await card.updateComplete;
      expect(mustQuery<HTMLDialogElement>(card, "dialog.sh-confirm-dialog").open).toBe(false);
      push({ ...payload, found: false, gateway: null });
      await card.updateComplete;
      expect(query(card, ".sh-reload-banner")).not.toBeNull();

      await vi.advanceTimersByTimeAsync(10_500);
      await card.updateComplete;
      expect(query(card, ".sh-reload-banner")).toBeNull();
      card.remove();
    } finally {
      vi.useRealTimers();
    }
  });

  it("handles non-subscribed self-test refreshes, unfocused error dismissal, clock ticks over collapsed stale groups, and fallback pairing events", async () => {
    vi.useFakeTimers();
    try {
      let selfTestRunning = false;
      const startGate = createDeferred<unknown>();
      const cancelGate = createDeferred<unknown>();
      const wsCalls: Array<Record<string, unknown>> = [];

      const makeStPayload = () =>
        makePayload({
          entry_id: null,
          can_manage_gateway: true,
          gateway: makeSystemHealthGateway({ last_answer_iso: null }),
          units: [
            makeUnit({
              key: "slave_2",
              name: "Living",
              slave: 2,
              available: false,
              connectivity: false,
              last_successful_update: null,
              read_groups: [makeReadGroup({ group: "flow", stale: true })],
            }),
          ],
          self_test: {
            status: selfTestRunning ? "running" : "idle",
            can_run: true,
            started_at: null,
            finished_at: null,
            current_room_key: null,
            current_step: null,
            total_units: 1,
            completed_units: 0,
            units: [],
          },
          pairing: makeGatewayPairingPayload({
            status: "failed",
            mode: "p2p",
            series_choice: "auto",
            current_pass: 1,
            total_passes: 2,
            started_at: "2026-12-22T19:50:00Z",
            error_code: "timeout",
          }),
        });

      const card = mountHealthCard(
        { show_header: true },
        makeMockHass({
          callWS: async (msg) => {
            wsCalls.push(msg);
            if (msg.type === WS_COMMANDS.startSelfTest) {
              selfTestRunning = true;
              return { ok: true };
            }
            if (msg.type === WS_COMMANDS.cancelSelfTest) {
              selfTestRunning = false;
              return { ok: true };
            }
            if (msg.type === WS_COMMANDS.syncGatewayTimeSettings) {
              throw new Error("Sync failed");
            }
            return makeStPayload();
          },
        }),
      );
      await vi.advanceTimersByTimeAsync(0);
      await card.updateComplete;

      // 1. Advance clock interval while expanded offline unit has collapsed read groups (hits collapseAll continue branch).
      await vi.advanceTimersByTimeAsync(10_500);
      await card.updateComplete;

      // 2. Non-subscribed startSelfTest & cancelSelfTest trigger fallback refresh.
      mustQuery<HTMLButtonElement>(card, ".sh-selftest-toggle").click();
      await card.updateComplete;
      // Make gateway online via fresh hass fetch for start/cancel.
      const onlinePayload = makePayload({
        entry_id: null,
        can_manage_gateway: true,
        units: [makeUnit({ key: "slave_2", name: "Living", slave: 2 })],
        self_test: {
          status: "idle",
          can_run: true,
          started_at: null,
          finished_at: null,
          current_room_key: null,
          current_step: null,
          total_units: 1,
          completed_units: 0,
          units: [],
        },
      });
      let failStart = true;
      window.localStorage.clear();
      const card2 = mountHealthCard(
        { show_header: true },
        makeMockHass({
          callWS: async (msg) => {
            wsCalls.push(msg);
            if (msg.type === WS_COMMANDS.startSelfTest) {
              if (failStart) {
                failStart = false;
                throw new Error("Busy");
              }
              selfTestRunning = true;
              return { ok: true };
            }
            if (msg.type === WS_COMMANDS.cancelSelfTest) {
              selfTestRunning = false;
              return { ok: true };
            }
            if (msg.type === WS_COMMANDS.syncGatewayTimeSettings) {
              throw new Error("Clock sync error");
            }
            return {
              ...onlinePayload,
              self_test: {
                ...onlinePayload.self_test!,
                status: selfTestRunning ? "running" : "idle",
              },
            };
          },
        }),
      );
      await vi.advanceTimersByTimeAsync(0);
      await card2.updateComplete;

      // Dismiss self-test error while focus is outside error box (restoreFocus = false).
      mustQuery<HTMLButtonElement>(card2, ".sh-selftest-toggle").click();
      await card2.updateComplete;
      mustQuery<HTMLButtonElement>(card2, ".sh-selftest-start").click();
      await Promise.resolve();
      await Promise.resolve();
      await card2.updateComplete;
      mustQuery<HTMLButtonElement>(card2, ".sh-selftest-error .mv-retry-btn").click();
      await card2.updateComplete;
      expect(query(card2, ".sh-selftest-error .mv-retry-btn")).toBeNull();

      // Non-subscribed start + cancel succeed and trigger fallback refresh.
      mustQuery<HTMLButtonElement>(card2, ".sh-selftest-start").click();
      await Promise.resolve();
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(0);
      await card2.updateComplete;
      mustQuery<HTMLButtonElement>(card2, ".sh-selftest-cancel").click();
      await Promise.resolve();
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(0);
      await card2.updateComplete;

      // Dismiss gateway action error without focus inside error box (restoreFocus = false).
      mustQuery<HTMLButtonElement>(card2, ".sh-gw-mgmt-toggle").click();
      await card2.updateComplete;
      mustQuery<HTMLButtonElement>(card2, '[data-action="sync-tz"]').click();
      await Promise.resolve();
      await Promise.resolve();
      await card2.updateComplete;
      mustQuery<HTMLButtonElement>(card2, ".sh-gw-mgmt-error .mv-retry-btn").click();
      await card2.updateComplete;
      expect(query(card2, ".sh-gw-mgmt-error .mv-retry-btn")).toBeNull();

      // Open pairing dialog and dispatch failure-acknowledged without detail.failureKey (uses fallback).
      mustQuery<HTMLButtonElement>(card2, ".sh-gw-mgmt-pair").click();
      await Promise.resolve();
      await Promise.resolve();
      await card2.updateComplete;
      const pairingEl = query(card2, "mv-pairing-dialog");
      if (pairingEl) {
        pairingEl.dispatchEvent(
          new CustomEvent("mv-pairing-failure-acknowledged", {
            bubbles: true,
            composed: true,
            detail: {},
          }),
        );
      }
      card2.remove();
      card.remove();

      // 3. Disconnecting mid-flight on startSelfTest and cancelSelfTest exits cleanly.
      window.localStorage.clear();
      const card3 = mountHealthCard(
        { show_header: true },
        makeMockHass({
          callWS: async (msg) => {
            if (msg.type === WS_COMMANDS.startSelfTest) return startGate.promise;
            return onlinePayload;
          },
        }),
      );
      await vi.advanceTimersByTimeAsync(0);
      await card3.updateComplete;
      mustQuery<HTMLButtonElement>(card3, ".sh-selftest-toggle").click();
      await card3.updateComplete;
      mustQuery<HTMLButtonElement>(card3, ".sh-selftest-start").click();
      card3.remove();
      startGate.reject(new Error("late start"));

      window.localStorage.clear();
      const card4 = mountHealthCard(
        { show_header: true },
        makeMockHass({
          callWS: async (msg) => {
            if (msg.type === WS_COMMANDS.cancelSelfTest) return cancelGate.promise;
            return {
              ...onlinePayload,
              self_test: { ...onlinePayload.self_test!, status: "running" },
            };
          },
        }),
      );
      await vi.advanceTimersByTimeAsync(0);
      await card4.updateComplete;
      mustQuery<HTMLButtonElement>(card4, ".sh-selftest-cancel").click();
      card4.remove();
      cancelGate.resolve({ ok: true });
      await Promise.resolve();
      await Promise.resolve();
      expect(wsCalls.some((m) => m.type === WS_COMMANDS.cancelSelfTest)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("restores disclosure states from localStorage, closes reset confirm on outside pointerdown, and closes open confirm dialog on live revocation", async () => {
    window.localStorage.setItem("meltem_disclosure_v1:system_health:cumulative", "1");
    window.localStorage.setItem("meltem_disclosure_v1:system_health:gateway_mgmt", "1");
    window.localStorage.setItem("meltem_disclosure_v1:system_health:selftest", "1");

    const payload = makePayload({
      can_manage_gateway: true,
      units: [makeUnit({ key: "slave_2", name: "Living", slave: 2 })],
      cumulative: makeResetCumulative({
        modbus_attempts_total: 100,
        modbus_failures_total: 2,
      }),
      self_test: makeSystemHealthSelfTest({ status: "idle", can_run: true }),
    });
    const { hass, push } = makeSubHass(payload);
    const card = mountHealthCard({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(query(card, ".sh-reset-trigger")).not.toBeNull();
    });

    // All three disclosures restored expanded from localStorage.
    expect(mustQuery(card, ".sh-cumulative-toggle").getAttribute("aria-expanded")).toBe("true");
    expect(mustQuery(card, ".sh-gw-mgmt-toggle").getAttribute("aria-expanded")).toBe("true");
    expect(mustQuery(card, ".sh-selftest-toggle").getAttribute("aria-expanded")).toBe("true");

    // Open reset confirm popout: pointerdown inside keeps it open, pointerdown outside closes it.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    const resetBar = mustQuery<HTMLElement>(card, "#sh-reset-confirm-bar");
    resetBar.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await card.updateComplete;
    expect(query(card, "#sh-reset-confirm-bar")).not.toBeNull();

    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await card.updateComplete;
    expect(query(card, "#sh-reset-confirm-bar")).toBeNull();

    // Open gateway confirm modal, then revoke can_manage_gateway -> closes open <dialog> cleanly.
    mustQuery<HTMLButtonElement>(card, '[data-action="reboot"]').click();
    await card.updateComplete;
    const dialog = mustQuery<HTMLDialogElement>(card, "dialog.sh-confirm-dialog");
    expect(dialog.open).toBe(true);

    push({ ...payload, can_manage_gateway: false });
    await card.updateComplete;
    expect(dialog.open).toBe(false);

    card.remove();
    window.localStorage.clear();
  });
});
