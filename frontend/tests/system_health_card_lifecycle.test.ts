import { describe, expect, it, vi } from "vitest";

import {
  MeltemSystemHealthCard,
  type SystemHealthCardConfig,
} from "../src/cards/system_health/system-health-card.ts";
import { defineElementOnce } from "../src/registry.ts";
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
  makeMockHass,
  makeSubHass,
  mockCallService,
  mockCallWS,
  settle,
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

const WS_SUB_TYPE = "meltem_ventilation/subscribe_system_health";

defineElementOnce(CARD_TAG, MeltemSystemHealthCard);

function setDocumentHidden(hidden: boolean): void {
  Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
}

describe("MeltemSystemHealthCard updates, lifecycle & accessibility", () => {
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

    // Persistent post-load alert region stays mounted with .is-empty when healthy, then announces refresh failures.
    const postErrorLive = mustQuery(card, '.sh-post-error[role="alert"]');
    expect(postErrorLive.classList.contains("is-empty")).toBe(true);

    // Watched entity change triggers fallback refresh; post-load error banner recovers on Retry.
    shouldFailWs = true;
    card.hass = {
      ...card.hass,
      states: { "binary_sensor.living_error": { state: "on" } },
    };
    await vi.waitFor(() => {
      expect(postErrorLive.classList.contains("is-empty")).toBe(false);
      expect(mustQuery(card, ".sh-post-error .mv-error-box").textContent).toContain(
        "Refresh timeout",
      );
    });
    shouldFailWs = false;
    mustQuery<HTMLButtonElement>(card, ".sh-post-error .mv-retry-btn").click();
    await vi.waitFor(() => {
      expect(postErrorLive.classList.contains("is-empty")).toBe(true);
      expect(query(card, ".sh-post-error .mv-error-box")).toBeNull();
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
    expect(query(card, ".mv-icon-badge.is-info")).not.toBeNull();

    push(
      makePayload({
        gateway: makeSystemHealthGateway({ connected: false, available_unit_count: 0 }),
        units: [makeUnit({ connectivity: false, available: false })],
      }),
    );
    await vi.waitFor(() => {
      expect(query(card, ".mv-icon-badge.is-error")).not.toBeNull();
    });
    // Gateway outage keeps KPI tiles calm/muted instead of red cascade.
    expect(mustQuery(card, ".sh-kpi-grid .mv-kpi-tile").classList.contains("is-error")).toBe(false);
    // Newly offline unit auto-expands when the user had not manually toggled it.
    expect(mustQuery(card, ".sh-unit-summary").getAttribute("aria-expanded")).toBe("true");

    card.remove();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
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
      "device_config_path",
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
    // Living Room is at index 1 (after urgency-sorted Bathroom); expanding confirms relative link stays disabled.
    queryAll<HTMLButtonElement>(card, ".sh-unit-summary")[1].click();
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
    mustQuery<HTMLButtonElement>(card, ".sh-cumulative-toggle").click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-cumulative-toggle").click();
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
      issue_report_url: "http://github.com/manndreas/meltem-ha/issues/new",
      can_manage_gateway: false,
      self_test: null,
      pairing: null,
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
          data_health_stale: null,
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

    // Sections expose landmark headings and tonal unit list exposes list/listitem semantics.
    expect(query(card, 'section[aria-labelledby="sh-gateway-heading"]')).not.toBeNull();
    expect(query(card, 'section[aria-labelledby="sh-units-heading"]')).not.toBeNull();
    expect(query(card, '.sh-unit-list[role="list"]')).not.toBeNull();
    expect(queryAll(card, '.sh-unit-item[role="listitem"]')).toHaveLength(3);

    // Urgency sort places Bad (offline+fault) at index 0, Wohnzimmer (stale+unknown) at index 1, Flur (ok) at index 2.
    // Offline and stale units auto-expand on initial load; expand healthy Flur at index 2 as well.
    const summaries = queryAll<HTMLButtonElement>(card, ".sh-unit-summary");
    expect(
      queryAll(summaries[0], ".mv-chip.is-compact").map((el) => el.textContent?.trim()),
    ).toEqual(["Störung", "Offline"]);
    expect(mustQuery(summaries[0], ".sh-unit-sub").textContent?.trim()).toBe("−60\u00a0dBm");
    expect(summaries[0].getAttribute("aria-expanded")).toBe("true");
    expect(
      queryAll(summaries[1], ".mv-chip.is-compact").map((el) => el.textContent?.trim()),
    ).toEqual(["Veraltet", "Wartet"]);
    expect(query(summaries[1], ".sh-unit-slave")).toBeNull();
    expect(query(summaries[1], ".sh-unit-sub")).toBeNull();
    expect(summaries[1].getAttribute("aria-expanded")).toBe("true");
    expect(mustQuery(summaries[2], ".sh-unit-sub").textContent?.trim()).toBe("Funk 1\u00a0Min.");
    expect(summaries[2].getAttribute("aria-expanded")).toBe("false");

    // Expand healthy Flur so all 3 details panels are visible.
    summaries[2].click();
    await card.updateComplete;

    const details = queryAll(card, ".sh-unit-details");
    expect(details).toHaveLength(3);
    // Panel 0 (Bad): offline connectivity chip (error), unknown data_health chip, scoped labels on chips & link.
    const badChipLabels = queryAll<HTMLButtonElement>(details[0], ".sh-chip-row button").map((b) =>
      b.getAttribute("aria-label"),
    );
    expect(badChipLabels).toContain("Getrennt – Bad");
    expect(badChipLabels).toContain("Datenstatus – Bad");
    const badDeviceLink = queryAll<HTMLAnchorElement>(details[0], ".sh-detail-actions a")[1];
    expect(badDeviceLink.getAttribute("aria-label")).toBe("Geräteseite – Bad");

    // Panel 1 (Wohnzimmer): blank errors omitted, unsafe device_url omitted, stale data-health renders as non-clickable span chip, scoped German link label, list roles.
    expect(query(details[1], ".sh-callout")).toBeNull();
    const livingChips = queryAll(details[1], ".sh-chip-row .mv-chip");
    expect(livingChips).toHaveLength(1);
    expect(livingChips[0].tagName).toBe("SPAN");
    expect(livingChips[0].classList.contains("is-warn")).toBe(true);
    expect(livingChips[0].textContent?.trim()).toBe("Daten veraltet");
    expect(query(details[1], ".sh-chip-row button")).toBeNull();
    expect(query(details[1], ".sh-write-err")).toBeNull();
    expect(query(details[1], '.sh-group-grid[role="list"]')).not.toBeNull();
    expect(query(details[1], '.sh-writes-list[role="list"]')).not.toBeNull();
    expect(mustQuery(details[1], ".sh-group-meta").textContent?.trim()).toBe("Timeout");
    const livingLinks = queryAll<HTMLAnchorElement>(details[1], "a");
    expect(livingLinks).toHaveLength(1);
    expect(livingLinks[0].getAttribute("aria-label")).toBe("Raum öffnen – Wohnzimmer");

    // Panel 2 (Flur): no telemetry chips when data_health_stale and entities are absent, no detail actions,
    // all-issue read groups start collapsed and reveal DIN 5008 grouped failure count ("1.234 Fehler") on expand.
    expect(query(details[2], ".sh-chip-row")).toBeNull();
    expect(query(details[2], ".sh-detail-actions")).toBeNull();
    expect(query(details[2], ".sh-group-meta")).toBeNull();
    mustQuery<HTMLButtonElement>(details[2], ".sh-groups-toggle").click();
    await card.updateComplete;
    expect(mustQuery(details[2], ".sh-group-meta").textContent?.trim()).toBe("1.234 Fehler");

    // Cumulative disclosure hides invalid period_started_at, non-finite counters, and blank reset entity.
    expect(query(card, ".sh-cum-grid")).toBeNull();
    expect(query(card, ".sh-reset-trigger")).toBeNull();
    expect(mustQuery(card, ".mv-disclosure-body").textContent).not.toContain("Zeitraum seit");
  });
});
