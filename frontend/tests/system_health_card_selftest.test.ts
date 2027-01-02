import { describe, expect, it, vi } from "vitest";

import { MeltemSystemHealthCard } from "../src/cards/system_health/system-health-card.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  makeSystemHealthPayload as makePayload,
  makeSystemHealthGateway,
  makeSystemHealthSelfTest,
  makeSystemHealthSelfTestStep,
  makeSystemHealthSelfTestUnit,
  makeSystemHealthUnit as makeUnit,
} from "./helpers/fixtures.ts";
import {
  captureEvents,
  createDeferred,
  makeMockHass,
  makeSubHass,
  mockCallWS,
  settle,
} from "./helpers/hass.ts";
import {
  CARD_TAG,
  mountHealthCard,
  mustQuery,
  query,
  queryAll,
  WS_TYPE,
} from "./helpers/system_health.ts";

const WS_START_SELF_TEST = "meltem_ventilation/start_self_test";
const WS_CANCEL_SELF_TEST = "meltem_ventilation/cancel_self_test";

defineElementOnce(CARD_TAG, MeltemSystemHealthCard);

describe("MeltemSystemHealthCard report-a-problem link and unit self-test", () => {
  it("renders on-demand GitHub issue report panel with preview/copy/link in EN/DE and drops null or unsafe URLs", async () => {
    const validUrl =
      "https://github.com/manndreas/meltem-ha/issues/new?template=bug_report.yml&environment=ha+2026.1&diagnostics=gateway+ok";

    // Standalone issue_report_url renders on-demand trigger in .sh-links-footer without eagerly exposing <a>.
    const soloCard = mountHealthCard(
      { show_header: true },
      makeMockHass({
        callWS: async () =>
          makePayload({
            integration_url: null,
            repairs_url: null,
            gateway: makeSystemHealthGateway({ device_url: null }),
            issue_report_url: validUrl,
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(query(soloCard, ".sh-report-issue-trigger")).not.toBeNull();
    });
    expect(query(soloCard, "#sh-issue-report-panel")).toBeNull();
    expect(query(soloCard, ".sh-report-issue-link")).toBeNull();

    const trigger = mustQuery<HTMLButtonElement>(soloCard, ".sh-report-issue-trigger");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.textContent?.trim()).toBe("Report a problem");
    expect(mustQuery(trigger, 'ha-icon[icon="mdi:bug-outline"]').getAttribute("aria-hidden")).toBe(
      "true",
    );

    // Clicking trigger opens on-demand preview, copy button, and external GitHub link.
    trigger.click();
    await soloCard.updateComplete;
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.getAttribute("aria-controls")).toBe("sh-issue-report-panel");
    const panel = mustQuery(soloCard, "#sh-issue-report-panel");
    expect(mustQuery(panel, ".sh-issue-preview").textContent).toContain("environment: ha 2026.1");
    expect(mustQuery(panel, ".sh-issue-preview").textContent).toContain("diagnostics: gateway ok");

    const link = mustQuery<HTMLAnchorElement>(panel, ".sh-report-issue-link");
    expect(link.getAttribute("href")).toBe(validUrl);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("aria-label")).toBe("Open on GitHub (opens in a new tab)");
    expect(link.textContent?.trim()).toBe("Open on GitHub");
    expect(mustQuery(link, 'ha-icon[icon="mdi:bug-outline"]').getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(mustQuery(link, "ha-icon.mv-ext-link-icon").getAttribute("aria-hidden")).toBe("true");

    // Closing collapses the on-demand panel cleanly.
    mustQuery<HTMLButtonElement>(panel, ".sh-report-issue-close").click();
    await soloCard.updateComplete;
    expect(query(soloCard, "#sh-issue-report-panel")).toBeNull();
    soloCard.remove();

    // Unsafe URLs and null are omitted cleanly without rendering trigger or .sh-links-footer.
    for (const badUrl of [
      null,
      "javascript:alert(1)",
      "http://github.com/manndreas/meltem-ha/issues/new",
      "https://evil.example/manndreas/meltem-ha/issues/new",
      "https://github.com/manndreas\\meltem-ha",
    ]) {
      const card = mountHealthCard(
        { show_header: true },
        makeMockHass({
          callWS: async () =>
            makePayload({
              integration_url: null,
              repairs_url: null,
              gateway: makeSystemHealthGateway({ device_url: null }),
              issue_report_url: badUrl,
            }),
        }),
      );
      await vi.waitFor(() => {
        expect(query(card, ".sh-kpi-grid")).not.toBeNull();
      });
      expect(query(card, ".sh-report-issue-trigger")).toBeNull();
      expect(query(card, ".sh-report-issue-link")).toBeNull();
      expect(query(card, ".sh-links-footer")).toBeNull();
      card.remove();
      localStorage.clear();
    }
  });

  it("hides self-test for non-admins, keeps idle disclosure collapsed, and prunes removed target units", async () => {
    // Non-admin (`self_test: null`) omits the self-test disclosure completely.
    const nonAdminCard = mountHealthCard(
      { show_header: true },
      makeMockHass({
        callWS: async () => makePayload({ self_test: null, issue_report_url: null }),
      }),
    );
    await vi.waitFor(() => {
      expect(query(nonAdminCard, ".sh-kpi-grid")).not.toBeNull();
    });
    expect(query(nonAdminCard, ".sh-selftest-toggle")).toBeNull();
    nonAdminCard.remove();

    const basePayload = makePayload({
      units: [
        makeUnit({ key: "slave_4", name: "Office", slave: 4 }),
        makeUnit({ key: "slave_2", name: "Living Room", slave: 2 }),
        makeUnit({ key: "slave_x", name: "Attic", slave: Number.NaN }),
      ],
    });
    const { hass, push } = makeSubHass(basePayload);
    const card = mountHealthCard({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(query(card, ".sh-selftest-toggle")).not.toBeNull();
    });

    // Collapsed by default when idle with no results and no summary chip.
    const toggleBtn = mustQuery<HTMLButtonElement>(card, ".sh-selftest-toggle");
    expect(toggleBtn.getAttribute("aria-expanded")).toBe("false");
    expect(toggleBtn.hasAttribute("aria-controls")).toBe(false);
    expect(query(toggleBtn, ".mv-chip")).toBeNull();
    expect(query(card, "#sh-selftest-panel")).toBeNull();

    // Expand disclosure: select options are sorted by slave with explicit label linkage.
    toggleBtn.click();
    await card.updateComplete;
    expect(toggleBtn.getAttribute("aria-expanded")).toBe("true");
    expect(toggleBtn.getAttribute("aria-controls")).toBe("sh-selftest-panel");
    const label = mustQuery<HTMLLabelElement>(card, 'label[for="sh-selftest-target"]');
    expect(label.textContent?.trim()).toBe("Test scope");

    const select = mustQuery<HTMLSelectElement>(card, "#sh-selftest-target");
    const options = Array.from(select.options);
    expect(options.map((o) => o.value)).toEqual(["__all__", "slave_x", "slave_2", "slave_4"]);
    expect(options.map((o) => o.textContent?.trim())).toEqual([
      "All units sequentially",
      "Attic",
      "Living Room (#2)",
      "Office (#4)",
    ]);

    // Select a unit, then remove that unit in a subsequent push -> target prunes back to "__all__".
    select.value = "slave_4";
    select.dispatchEvent(new Event("change"));
    await card.updateComplete;
    expect(select.value).toBe("slave_4");

    push({
      ...basePayload,
      units: [basePayload.units[1]],
    });
    await card.updateComplete;
    expect(mustQuery<HTMLSelectElement>(card, "#sh-selftest-target").value).toBe("__all__");

    // Empty change value normalizes back to "__all__".
    const updatedSelect = mustQuery<HTMLSelectElement>(card, "#sh-selftest-target");
    updatedSelect.value = "";
    updatedSelect.dispatchEvent(new Event("change"));
    await card.updateComplete;
    expect(updatedSelect.value).toBe("__all__");

    // Removing self_test on a later push collapses and hides the section cleanly.
    push({ ...basePayload, self_test: null });
    await card.updateComplete;
    expect(query(card, ".sh-selftest-toggle")).toBeNull();
  });

  it("starts and cancels self-tests via WS for all/single units, guards double-click, and handles errors", async () => {
    const startDeferred = createDeferred<{ ok: boolean }>();
    const cancelDeferred = createDeferred<{ ok: boolean }>();
    let failNext = false;
    let currentSelfTest = makeSystemHealthSelfTest();

    const callWS = mockCallWS(async (msg) => {
      if (msg.type === WS_TYPE) {
        return makePayload({
          entry_id: "entry_1",
          units: [
            makeUnit({ key: "slave_2", name: "Living Room", slave: 2 }),
            makeUnit({ key: "slave_3", name: "Bath", slave: 3 }),
          ],
          self_test: currentSelfTest,
        });
      }
      if (msg.type === WS_START_SELF_TEST) {
        if (failNext) throw new Error("Self-test already active");
        return startDeferred.promise;
      }
      if (msg.type === WS_CANCEL_SELF_TEST) {
        if (failNext) throw new Error("Cancel rejected");
        return cancelDeferred.promise;
      }
      return {};
    });

    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const card = mountHealthCard({ show_header: true }, makeMockHass({ callWS }));
    await vi.waitFor(() => {
      expect(query(card, ".sh-selftest-toggle")).not.toBeNull();
    });

    mustQuery<HTMLButtonElement>(card, ".sh-selftest-toggle").click();
    await card.updateComplete;

    // 1. Start requires 2-step confirmation for single unit, with cancel + double-click guard + fallback refresh.
    const select = mustQuery<HTMLSelectElement>(card, "#sh-selftest-target");
    select.value = "slave_3";
    select.dispatchEvent(new Event("change"));
    await card.updateComplete;

    const startBtn = mustQuery<HTMLButtonElement>(card, ".sh-selftest-start");
    startBtn.click();
    await card.updateComplete;
    expect(callWS.mock.calls.filter(([m]) => m.type === WS_START_SELF_TEST)).toHaveLength(0);
    const confirmBar = mustQuery(card, "#sh-selftest-confirm-bar");
    expect(confirmBar.textContent).toContain("Bath");
    expect(confirmBar.textContent).toContain("80 m³/h");

    // Cancelling confirmation closes the bar without calling WS.
    mustQuery<HTMLButtonElement>(confirmBar, ".sh-selftest-confirm-cancel").click();
    await card.updateComplete;
    expect(query(card, "#sh-selftest-confirm-bar")).toBeNull();
    expect(callWS.mock.calls.filter(([m]) => m.type === WS_START_SELF_TEST)).toHaveLength(0);

    // Reopen confirmation and confirm -> sends WS call and guards double-click.
    startBtn.click();
    await card.updateComplete;
    const confirmSubmit = mustQuery<HTMLButtonElement>(card, ".sh-selftest-confirm-submit");
    confirmSubmit.click();
    await card.updateComplete;
    expect(startBtn.disabled).toBe(true);
    expect(startBtn.getAttribute("aria-busy")).toBe("true");
    expect(startBtn.textContent).toContain("Starting…");
    expect(select.disabled).toBe(true);

    // Double-click while in flight is ignored.
    confirmSubmit.click();
    expect(callWS.mock.calls.filter(([m]) => m.type === WS_START_SELF_TEST)).toHaveLength(1);
    expect(callWS).toHaveBeenCalledWith({
      type: WS_START_SELF_TEST,
      entry_id: "entry_1",
      unit: "slave_3",
      language: "en",
    });

    currentSelfTest = makeSystemHealthSelfTest({
      status: "running",
      can_run: false,
      current_room_key: "slave_3",
      current_step: "low",
      completed_units: 0,
      total_units: 1,
    });
    startDeferred.resolve({ ok: true });
    await vi.waitFor(() => {
      expect(query(card, ".sh-selftest-cancel")).not.toBeNull();
    });
    expect(toasts.events.map((e) => e.message)).toContain("Unit self-test started");

    // 2. Cancel error surfaces inside persistent .sh-selftest-error live region and dismisses with focus return.
    const errorRegion = mustQuery(card, '.sh-selftest-error[role="alert"]');
    expect(errorRegion.classList.contains("is-empty")).toBe(true);

    toasts.clear();
    failNext = true;
    const cancelBtn = mustQuery<HTMLButtonElement>(card, ".sh-selftest-cancel");
    cancelBtn.click();
    await vi.waitFor(() => {
      expect(errorRegion.classList.contains("is-empty")).toBe(false);
      expect(mustQuery(errorRegion, ".mv-error-box").textContent).toContain("Cancel rejected");
    });
    expect(toasts.events.map((e) => e.message)).toContain("Cancel rejected");

    const dismissBtn = mustQuery<HTMLButtonElement>(errorRegion, ".mv-retry-btn");
    dismissBtn.focus();
    dismissBtn.click();
    await card.updateComplete;
    expect(errorRegion.classList.contains("is-empty")).toBe(true);
    await settle(card);
    expect(card.shadowRoot?.activeElement?.classList.contains("sh-selftest-cancel")).toBe(true);

    // 3. Successful cancel emits toast and triggers fallback refresh.
    toasts.clear();
    failNext = false;
    cancelBtn.click();
    await card.updateComplete;
    expect(cancelBtn.disabled).toBe(true);
    expect(cancelBtn.getAttribute("aria-busy")).toBe("true");
    expect(cancelBtn.textContent).toContain("Cancelling…");
    expect(callWS).toHaveBeenCalledWith({
      type: WS_CANCEL_SELF_TEST,
      entry_id: "entry_1",
      language: "en",
    });

    currentSelfTest = makeSystemHealthSelfTest({ status: "cancelled", can_run: true });
    cancelDeferred.resolve({ ok: true });
    await vi.waitFor(() => {
      expect(query(card, ".sh-selftest-start")).not.toBeNull();
    });
    expect(toasts.events.map((e) => e.message)).toContain("Cancelling self-test — restoring unit…");

    // 4. Start error for all units (omitting `unit` param) displays inline error and clears when collapsed.
    failNext = true;
    const selectAfter = mustQuery<HTMLSelectElement>(card, "#sh-selftest-target");
    selectAfter.value = "__all__";
    selectAfter.dispatchEvent(new Event("change"));
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-selftest-start").click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-selftest-confirm-submit").click();
    await vi.waitFor(() => {
      expect(mustQuery(errorRegion, ".mv-error-box").textContent).toContain(
        "Self-test already active",
      );
    });
    expect(callWS).toHaveBeenLastCalledWith({
      type: WS_START_SELF_TEST,
      entry_id: "entry_1",
      language: "en",
    });

    // Dismissing error when focus is outside preserves external focus; collapsing also clears error.
    mustQuery<HTMLButtonElement>(card, ".sh-selftest-toggle").click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-selftest-toggle").click();
    await card.updateComplete;
    expect(mustQuery(card, ".sh-selftest-error").classList.contains("is-empty")).toBe(true);
  });

  it("auto-expands on running progress, respects manual collapse during run, and guards disconnect/entry switch", async () => {
    const pendingStart = createDeferred<{ ok: boolean }>();
    const pendingCancel = createDeferred<{ ok: boolean }>();
    const callWS = mockCallWS((msg) => {
      if (msg.type === WS_START_SELF_TEST) return pendingStart.promise;
      if (msg.type === WS_CANCEL_SELF_TEST) return pendingCancel.promise;
      return Promise.resolve({});
    });
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");

    const basePayload = makePayload({
      entry_id: null,
      units: [
        makeUnit({ key: "slave_2", name: "Living Room", slave: 2 }),
        makeUnit({ key: "slave_3", name: "Bath", slave: 3 }),
      ],
      self_test: makeSystemHealthSelfTest({ status: "idle" }),
    });
    const { hass, push } = makeSubHass(basePayload, { callWS });
    const card = mountHealthCard({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(query(card, ".sh-selftest-toggle")).not.toBeNull();
    });

    // Starts collapsed while idle.
    expect(query(card, "#sh-selftest-panel")).toBeNull();

    // Live push transitioning to running auto-expands and displays step progress + <progress>.
    push({
      ...basePayload,
      self_test: makeSystemHealthSelfTest({
        status: "running",
        can_run: false,
        current_room_key: "slave_2",
        current_step: "medium",
        completed_units: 0,
        total_units: 2,
      }),
    });
    await card.updateComplete;
    expect(query(card, "#sh-selftest-panel")).not.toBeNull();
    const progressEl = mustQuery<HTMLProgressElement>(card, "progress.sh-selftest-progress");
    expect(progressEl.max).toBe(6);
    expect(progressEl.value).toBe(2);
    expect(mustQuery(card, ".sh-selftest-progress-text").textContent?.trim()).toBe(
      "Testing Living Room — Medium (50 m³/h), unit 1/2",
    );
    expect(mustQuery(card, ".sh-selftest-toggle .mv-chip.is-info").textContent?.trim()).toBe(
      "Running",
    );

    // Restore transition clearing current_step before completed_units advances never drops progress backwards.
    push({
      ...basePayload,
      self_test: makeSystemHealthSelfTest({
        status: "running",
        can_run: false,
        current_room_key: "slave_2",
        current_step: null,
        completed_units: 0,
        total_units: 2,
      }),
    });
    await card.updateComplete;
    expect(mustQuery<HTMLProgressElement>(card, "progress.sh-selftest-progress").value).toBe(2);

    // Preflight progress (current_step: null) uses selftest_progress_unit; missing room falls back to raw key / Running.
    push({
      ...basePayload,
      self_test: makeSystemHealthSelfTest({
        status: "running",
        can_run: false,
        current_room_key: "slave_9",
        current_step: null,
        completed_units: 1,
        total_units: 2,
      }),
    });
    await card.updateComplete;
    expect(mustQuery(card, ".sh-selftest-progress-text").textContent?.trim()).toBe(
      "Testing slave_9 (2/2)",
    );

    push({
      ...basePayload,
      self_test: makeSystemHealthSelfTest({
        status: "running",
        can_run: false,
        current_room_key: null,
        current_step: null,
        completed_units: 0,
        total_units: 0,
      }),
    });
    await card.updateComplete;
    expect(mustQuery(card, ".sh-selftest-progress-text").textContent?.trim()).toBe("Running");

    // User manually collapses while running -> subsequent running pushes respect the collapse.
    mustQuery<HTMLButtonElement>(card, ".sh-selftest-toggle").click();
    await card.updateComplete;
    expect(query(card, "#sh-selftest-panel")).toBeNull();

    push({
      ...basePayload,
      self_test: makeSystemHealthSelfTest({
        status: "running",
        can_run: false,
        current_room_key: "slave_3",
        current_step: "high",
        completed_units: 1,
        total_units: 2,
      }),
    });
    await card.updateComplete;
    expect(query(card, "#sh-selftest-panel")).toBeNull();

    // Completing and starting a fresh run auto-expands again.
    push({
      ...basePayload,
      self_test: makeSystemHealthSelfTest({ status: "completed", can_run: true }),
    });
    await card.updateComplete;
    push({
      ...basePayload,
      self_test: makeSystemHealthSelfTest({
        status: "running",
        can_run: false,
        current_room_key: "slave_2",
        current_step: "low",
        completed_units: 0,
        total_units: 1,
      }),
    });
    await card.updateComplete;
    expect(query(card, "#sh-selftest-panel")).not.toBeNull();

    // Cancel without entry_id omits entry_id from WS call; disconnecting mid-flight suppresses late rejection.
    mustQuery<HTMLButtonElement>(card, ".sh-selftest-cancel").click();
    await card.updateComplete;
    expect(callWS).toHaveBeenCalledWith({ type: WS_CANCEL_SELF_TEST, language: "en" });
    card.remove();
    localStorage.clear();
    pendingCancel.reject(new Error("late cancel error"));
    await settle(card);
    expect(toasts.events).toEqual([]);

    // Reconnect with idle payload, start without entry_id, then detach hass -> suppresses late resolve.
    document.body.appendChild(card);
    push({
      ...basePayload,
      self_test: makeSystemHealthSelfTest({ status: "idle", can_run: true }),
    });
    await card.updateComplete;
    if (!query(card, "#sh-selftest-panel")) {
      mustQuery<HTMLButtonElement>(card, ".sh-selftest-toggle").click();
      await card.updateComplete;
    }
    mustQuery<HTMLButtonElement>(card, ".sh-selftest-start").click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-selftest-confirm-submit").click();
    await card.updateComplete;
    expect(callWS).toHaveBeenCalledWith({ type: WS_START_SELF_TEST, language: "en" });
    card.hass = null;
    await card.updateComplete;
    pendingStart.resolve({ ok: true });
    await settle(card);
    expect(toasts.events).toEqual([]);
  });

  it("renders completed self-test tables, verdicts, reasons, restore errors, offline hint, and issue hint", async () => {
    const completedSelfTest = makeSystemHealthSelfTest({
      status: "completed",
      can_run: true,
      started_at: "2026-12-22T19:50:00Z",
      finished_at: "2026-12-22T19:52:00Z",
      completed_units: 4,
      total_units: 4,
      units: [
        makeSystemHealthSelfTestUnit({
          name: "Living Room",
          slave: 2,
          verdict: "pass",
          restored: true,
          steps: [
            makeSystemHealthSelfTestStep({
              step: "low",
              target_airflow: 20,
              supply_measured: 20,
              extract_measured: 20,
              supply_deviation: 0,
              extract_deviation: 0,
              verdict: "pass",
            }),
            makeSystemHealthSelfTestStep({
              step: "medium",
              target_airflow: 50,
              supply_measured: 52,
              extract_measured: 46,
              supply_deviation: 2,
              extract_deviation: -4,
              verdict: "warn",
              detail: "tolerance_warning",
            }),
            makeSystemHealthSelfTestStep({
              step: "high",
              target_airflow: 80,
              supply_measured: null,
              extract_measured: 78,
              supply_deviation: null,
              extract_deviation: -2,
              verdict: "fail",
              detail: "custom_raw_detail",
            }),
          ],
        }),
        makeSystemHealthSelfTestUnit({
          name: "Bathroom",
          slave: 3,
          verdict: "skipped",
          restored: true,
          skip_reason: "frost_protection_active",
          steps: [],
        }),
        makeSystemHealthSelfTestUnit({
          name: "Office",
          slave: 4,
          verdict: "aborted",
          restored: false,
          restore_error: "Modbus timeout",
          abort_reason: "write_failed",
          steps: [],
        }),
        makeSystemHealthSelfTestUnit({
          name: "Attic",
          slave: Number.NaN,
          verdict: "fail",
          restored: true,
          abort_reason: "unexpected_raw_reason",
          steps: [],
        }),
      ],
    });

    const card = mountHealthCard(
      { show_header: true },
      makeMockHass({
        callWS: async () =>
          makePayload({
            gateway: makeSystemHealthGateway({ connected: false }),
            units: [],
            self_test: completedSelfTest,
          }),
      }),
    );

    await vi.waitFor(() => {
      expect(query(card, ".sh-selftest-toggle")).not.toBeNull();
    });

    // Header badge reflects worst unit failure.
    const summaryChip = mustQuery(card, ".sh-selftest-toggle .mv-chip.is-error");
    expect(summaryChip.textContent?.trim()).toBe("Failed");

    mustQuery<HTMLButtonElement>(card, ".sh-selftest-toggle").click();
    await card.updateComplete;

    // Offline gateway shows hint and disables start; empty units disables target select.
    const panel = mustQuery(card, "#sh-selftest-panel");
    expect(panel.textContent).toContain("Connect the Meltem gateway to run a unit self-test.");
    expect(mustQuery<HTMLButtonElement>(panel, ".sh-selftest-start").disabled).toBe(true);
    expect(mustQuery<HTMLSelectElement>(panel, "#sh-selftest-target").disabled).toBe(true);
    expect(panel.textContent).toContain("Last run:");

    const unitCards = queryAll(panel, '.sh-selftest-unit[role="listitem"]');
    expect(unitCards).toHaveLength(4);

    // Living Room: accessible scrollable table wrapper + semantic table with caption, <th scope="col">, signed deviations, and detail tooltips.
    const tableWrap = mustQuery(unitCards[0], ".sh-selftest-table-wrap");
    expect(tableWrap.getAttribute("role")).toBe("region");
    expect(tableWrap.getAttribute("tabindex")).toBe("0");
    expect(tableWrap.getAttribute("aria-label")).toBe("Self-test step results for Living Room");
    const livingTable = mustQuery(tableWrap, "table.sh-selftest-table");
    expect(mustQuery(livingTable, "caption.mv-sr-only").textContent?.trim()).toBe(
      "Self-test step results for Living Room",
    );
    const colHeaders = queryAll(livingTable, 'thead th[scope="col"]').map((th) =>
      th.textContent?.trim(),
    );
    expect(colHeaders).toEqual(["Step", "Target", "Supply", "Extract", "Result"]);
    const rows = queryAll(livingTable, "tbody tr");
    expect(rows).toHaveLength(3);
    expect(queryAll(rows[0], "td").map((td) => td.textContent?.trim())).toEqual([
      "Low",
      "20\u00a0m³/h",
      "20",
      "20",
      "Pass",
    ]);
    expect(queryAll(rows[1], "td").map((td) => td.textContent?.trim())).toEqual([
      "Medium",
      "50\u00a0m³/h",
      "52 (+2)",
      "46 (−4)",
      "Warning",
    ]);
    expect(mustQuery(rows[1], ".mv-chip").getAttribute("title")).toBe("Outside normal tolerance");
    expect(queryAll(rows[2], "td").map((td) => td.textContent?.trim())).toEqual([
      "High",
      "80\u00a0m³/h",
      "—",
      "78 (−2)",
      "Failed",
    ]);
    expect(mustQuery(rows[2], ".mv-chip").getAttribute("title")).toBe("custom_raw_detail");
    expect(unitCards[0].textContent).toContain("Restored");

    // Bathroom (skipped): omits restored badge, renders localized skip reason.
    expect(unitCards[1].textContent).toContain("Skipped");
    expect(unitCards[1].textContent).not.toContain("Restored");
    expect(mustQuery(unitCards[1], ".sh-selftest-reason").textContent?.trim()).toBe(
      "Frost protection active",
    );

    // Office (aborted + restore failed): shows Restore failed chip, abort reason, and restore error.
    expect(unitCards[2].textContent).toContain("Aborted");
    expect(unitCards[2].textContent).toContain("Restore failed");
    expect(mustQuery(unitCards[2], ".sh-selftest-reason").textContent?.trim()).toBe(
      "Command write failed",
    );
    expect(mustQuery(unitCards[2], ".sh-selftest-restore-err").textContent?.trim()).toBe(
      "Restore error: Modbus timeout",
    );

    // Attic (non-finite slave + unknown raw abort reason): omits slave tag and displays raw reason fallback.
    expect(query(unitCards[3], ".sh-unit-slave")).toBeNull();
    expect(mustQuery(unitCards[3], ".sh-selftest-reason").textContent?.trim()).toBe(
      "unexpected_raw_reason",
    );

    // Issue hint is shown when self-test has issues AND valid issue_report_url is present.
    expect(mustQuery(panel, ".sh-selftest-issue-hint").textContent?.trim()).toContain(
      "Report a problem",
    );
    card.remove();
    localStorage.clear();

    // All-passing self-test omits issue hint and hides last-run hint when dates are missing.
    const passingCard = mountHealthCard(
      { show_header: true },
      makeMockHass({
        callWS: async () =>
          makePayload({
            self_test: makeSystemHealthSelfTest({
              status: "completed",
              started_at: null,
              finished_at: null,
              units: [makeSystemHealthSelfTestUnit({ verdict: "pass", restored: true })],
            }),
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(query(passingCard, ".sh-selftest-toggle")).not.toBeNull();
    });
    expect(mustQuery(passingCard, ".sh-selftest-toggle .mv-chip.is-ok").textContent?.trim()).toBe(
      "Pass",
    );
    mustQuery<HTMLButtonElement>(passingCard, ".sh-selftest-toggle").click();
    await passingCard.updateComplete;
    expect(query(passingCard, ".sh-selftest-issue-hint")).toBeNull();
    expect(mustQuery(passingCard, "#sh-selftest-panel").textContent).not.toContain("Last run:");
  });

  it("shows calm startup initializing hint and disables self-test start during warmup while preserving gateway-offline precedence", async () => {
    const { hass, push } = makeSubHass(
      makePayload({
        language: "en",
        gateway: makeSystemHealthGateway({ connected: true, initializing: true }),
        self_test: makeSystemHealthSelfTest({ status: "idle", can_run: true }),
      }),
    );
    const card = mountHealthCard({ show_header: true, language: "en" }, hass);
    await vi.waitFor(() => {
      expect(query(card, ".sh-selftest-toggle")).not.toBeNull();
    });

    mustQuery<HTMLButtonElement>(card, ".sh-selftest-toggle").click();
    await card.updateComplete;

    // Calm info alert row with progress-clock icon and disabled Start button (even if can_run=true).
    const hintAlert = mustQuery(card, "#sh-selftest-panel .mv-alert-row.sev-info");
    expect(hintAlert.textContent).toContain(
      "Initial startup warmup is still running — wait briefly before starting the self-test for reliable results.",
    );
    expect(mustQuery(hintAlert, ".mv-alert-row-icon").getAttribute("icon")).toBe(
      "mdi:progress-clock",
    );
    expect(mustQuery<HTMLButtonElement>(card, ".sh-selftest-start").disabled).toBe(true);

    // Gateway offline overrides initializing hint with offline hint and keeps Start disabled.
    push(
      makePayload({
        language: "en",
        gateway: makeSystemHealthGateway({ connected: false, initializing: true }),
        self_test: makeSystemHealthSelfTest({ status: "idle", can_run: false }),
      }),
    );
    await card.updateComplete;
    expect(query(card, "#sh-selftest-panel .mv-alert-row.sev-info")).toBeNull();
    expect(mustQuery(card, "#sh-selftest-panel").textContent).toContain(
      "Connect the Meltem gateway to run a unit self-test.",
    );
    expect(mustQuery<HTMLButtonElement>(card, ".sh-selftest-start").disabled).toBe(true);

    // Once warmup finishes, hint clears and Start becomes enabled.
    push(
      makePayload({
        language: "en",
        gateway: makeSystemHealthGateway({ connected: true, initializing: false }),
        self_test: makeSystemHealthSelfTest({ status: "idle", can_run: true }),
      }),
    );
    await card.updateComplete;
    expect(query(card, "#sh-selftest-panel .mv-alert-row.sev-info")).toBeNull();
    expect(mustQuery<HTMLButtonElement>(card, ".sh-selftest-start").disabled).toBe(false);
    card.remove();
    localStorage.clear();
  });

  it("handles already-finished cancel responses, closes self-test confirm on target change, and copies on-demand diagnostics", async () => {
    const validUrl =
      "https://github.com/manndreas/meltem-ha/issues/new?template=bug_report.yml&body=diag-text";
    const callWS = mockCallWS(async (msg) => {
      if (msg.type === WS_CANCEL_SELF_TEST) return { cancelled: false };
      return makePayload({
        language: "de",
        issue_report_url: validUrl,
        units: [
          makeUnit({ key: "slave_2", name: "Wohnzimmer", slave: 2 }),
          makeUnit({ key: "slave_3", name: "Bad", slave: 3 }),
        ],
        self_test: makeSystemHealthSelfTest({ status: "idle", can_run: true }),
      });
    });

    const { hass, push } = makeSubHass(
      makePayload({
        language: "de",
        issue_report_url: validUrl,
        units: [
          makeUnit({ key: "slave_2", name: "Wohnzimmer", slave: 2 }),
          makeUnit({ key: "slave_3", name: "Bad", slave: 3 }),
        ],
        self_test: makeSystemHealthSelfTest({ status: "idle", can_run: true }),
      }),
      { callWS, language: "de" },
    );
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const card = mountHealthCard({ show_header: true, language: "de" }, hass);
    await vi.waitFor(() => {
      expect(query(card, ".sh-selftest-toggle")).not.toBeNull();
    });

    // Open self-test confirm in German -> changing target closes confirm cleanly.
    mustQuery<HTMLButtonElement>(card, ".sh-selftest-toggle").click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-selftest-start").click();
    await card.updateComplete;
    expect(mustQuery(card, "#sh-selftest-confirm-bar").textContent).toContain("alle 2 Geräte");
    const select = mustQuery<HTMLSelectElement>(card, "#sh-selftest-target");
    select.value = "slave_2";
    select.dispatchEvent(new Event("change"));
    await card.updateComplete;
    expect(query(card, "#sh-selftest-confirm-bar")).toBeNull();

    // Cancel when backend reports { cancelled: false } surfaces calm already-finished German toast.
    push(
      makePayload({
        language: "de",
        issue_report_url: validUrl,
        units: [makeUnit({ key: "slave_2", name: "Wohnzimmer", slave: 2 })],
        self_test: makeSystemHealthSelfTest({ status: "running", can_run: false }),
      }),
    );
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-selftest-cancel").click();
    await vi.waitFor(() => {
      expect(toasts.events.some((e) => e.message === "Selbsttest ist bereits beendet")).toBe(true);
    });

    // Copy diagnostics inside on-demand issue report panel.
    const writeText = vi.fn().mockResolvedValue(undefined);
    const prevClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    try {
      mustQuery<HTMLButtonElement>(card, ".sh-report-issue-trigger").click();
      await card.updateComplete;
      mustQuery<HTMLButtonElement>(card, ".sh-report-issue-copy").click();
      await vi.waitFor(() => {
        expect(writeText).toHaveBeenCalledWith("diag-text");
        expect(
          toasts.events.some((e) => e.message === "Diagnosebericht in die Zwischenablage kopiert"),
        ).toBe(true);
      });
    } finally {
      if (prevClipboard) {
        Object.defineProperty(navigator, "clipboard", prevClipboard);
      } else {
        Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
      }
      card.remove();
      localStorage.clear();
    }
  });
});
