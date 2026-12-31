import { afterEach, describe, expect, it, vi } from "vitest";

import "../src/components/pairing_dialog.ts";
import type {
  MeltemPairingDialog,
  PairingCompletedEventDetail,
} from "../src/components/pairing_dialog.ts";
import type { GatewayPairingPayload } from "../src/generated/ws_types.ts";
import { makeGatewayPairingPayload } from "./helpers/fixtures.ts";
import { captureEvents, createDeferred, makeMockHass, mockCallWS } from "./helpers/hass.ts";

function mountDialog(props: Partial<MeltemPairingDialog> = {}): MeltemPairingDialog {
  const el = document.createElement("mv-pairing-dialog") as MeltemPairingDialog;
  el.lang = "en";
  el.entryId = "e1";
  el.freeSlaves = [4, 5, 6];
  el.pairing = makeGatewayPairingPayload();
  el.hass = makeMockHass({ callWS: mockCallWS(async () => makeGatewayPairingPayload()) });
  Object.assign(el, props);
  document.body.appendChild(el);
  return el;
}

function mustQuery<T extends Element = HTMLElement>(host: MeltemPairingDialog, sel: string): T {
  const el = host.shadowRoot?.querySelector<T>(sel);
  if (!el) throw new Error(`Expected selector "${sel}" in <mv-pairing-dialog>`);
  return el;
}

function query<T extends Element = HTMLElement>(host: MeltemPairingDialog, sel: string): T | null {
  return host.shadowRoot?.querySelector<T>(sel) ?? null;
}

function queryAll<T extends Element = HTMLElement>(host: MeltemPairingDialog, sel: string): T[] {
  return Array.from(host.shadowRoot?.querySelectorAll<T>(sel) ?? []);
}

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("MeltemPairingDialog (<mv-pairing-dialog>)", () => {
  it("walks through Step 1 validation, advanced options, Step 2 power-cycle, and starts P2P pairing", async () => {
    const startSnap = makeGatewayPairingPayload({
      status: "running",
      mode: "p2p",
      series_choice: "m_wrg_ii",
      current_pass: 1,
      total_passes: 1,
      slave: 5,
      started_at: "2026-12-30T12:00:00Z",
      expires_at_utc: "2026-12-30T12:00:45Z",
    });
    const callWS = mockCallWS(async () => startSnap);
    const dlg = mountDialog({
      hass: makeMockHass({ callWS }),
      open: true,
    });
    const refreshEvents = captureEvents(dlg, "mv-pairing-refresh");
    await dlg.updateComplete;

    const nativeDialog = mustQuery<HTMLDialogElement>(dlg, "dialog.mv-pd-dialog");
    expect(nativeDialog.open).toBe(true);
    expect(nativeDialog.hasAttribute("role")).toBe(false);
    expect(nativeDialog.hasAttribute("aria-modal")).toBe(false);

    // Code input has explicit dir="ltr" and validates empty submit + live feedback.
    const codeInput = mustQuery<HTMLInputElement>(dlg, "#mv-pd-code");
    expect(codeInput.getAttribute("dir")).toBe("ltr");
    mustQuery<HTMLFormElement>(dlg, "form").dispatchEvent(
      new Event("submit", { cancelable: true }),
    );
    await dlg.updateComplete;
    expect(codeInput.getAttribute("aria-invalid")).toBe("true");
    expect(mustQuery(dlg, "#mv-pd-code-feedback").textContent).toContain("DataMatrix");

    // Gateway QR code shows dedicated error; valid M-WRG-II DataMatrix shows series chip.
    codeInput.value = "BRDG-02EM23?P123456";
    codeInput.dispatchEvent(new Event("input"));
    codeInput.dispatchEvent(new Event("blur"));
    await dlg.updateComplete;
    expect(mustQuery(dlg, "#mv-pd-code-feedback").textContent).toContain("gateway QR code");

    codeInput.value = "VMD-22RPS44?R0A1B2C";
    codeInput.dispatchEvent(new Event("input"));
    await dlg.updateComplete;
    expect(codeInput.getAttribute("aria-invalid")).toBe("false");
    expect(mustQuery(dlg, "#mv-pd-code-feedback").textContent).toContain("M-WRG-II");
    expect(mustQuery(dlg, "#mv-pd-code-feedback").textContent).toContain("R0A1B2C");

    // M-WRG-S code & bare R-code feedback branches.
    codeInput.value = "VMD-22RES22?R00FF11";
    codeInput.dispatchEvent(new Event("input"));
    await dlg.updateComplete;
    expect(mustQuery(dlg, "#mv-pd-code-feedback").textContent).toContain("M-WRG-S");

    codeInput.value = "R000001";
    codeInput.dispatchEvent(new Event("input"));
    await dlg.updateComplete;
    expect(mustQuery(dlg, "#mv-pd-code-feedback").textContent).toContain("R000001");

    // Advanced disclosure is collapsed by default; expand and pick series + target slave.
    const advBtn = mustQuery<HTMLButtonElement>(dlg, ".mv-pd-advanced-btn");
    expect(advBtn.getAttribute("aria-expanded")).toBe("false");
    expect(query(dlg, "#mv-pd-advanced-panel")).toBeNull();
    advBtn.click();
    await dlg.updateComplete;
    expect(advBtn.getAttribute("aria-expanded")).toBe("true");

    const seriesSelect = mustQuery<HTMLSelectElement>(dlg, "#mv-pd-series");
    seriesSelect.value = "m_wrg_ii";
    seriesSelect.dispatchEvent(new Event("change"));
    const slaveSelect = mustQuery<HTMLSelectElement>(dlg, "#mv-pd-slave");
    slaveSelect.value = "5";
    slaveSelect.dispatchEvent(new Event("change"));
    await dlg.updateComplete;

    // Submit Step 1 -> Step 2 (power cycle instructions).
    mustQuery<HTMLFormElement>(dlg, "form").dispatchEvent(
      new Event("submit", { cancelable: true }),
    );
    await dlg.updateComplete;
    expect(mustQuery(dlg, ".mv-pd-instructions").textContent).toContain("5 s");
    expect(mustQuery(dlg, ".mv-pd-instructions").textContent).toContain("5 min");

    // Back returns to Step 1 preserving inputs; Continue returns to Step 2.
    mustQuery<HTMLButtonElement>(dlg, ".mv-dialog-actions .mv-btn-secondary").click();
    await dlg.updateComplete;
    expect(mustQuery<HTMLInputElement>(dlg, "#mv-pd-code").value).toBe("R000001");
    mustQuery<HTMLFormElement>(dlg, "form").dispatchEvent(
      new Event("submit", { cancelable: true }),
    );
    await dlg.updateComplete;

    // Start pairing -> calls WS and advances to Step 3.
    mustQuery<HTMLButtonElement>(dlg, ".mv-dialog-actions .mv-btn-primary").click();
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledWith({
        type: "meltem_ventilation/start_unit_pairing",
        mode: "p2p",
        pairing_code: "R000001",
        series: "m_wrg_ii",
        target_slave: 5,
        entry_id: "e1",
        language: "en",
      });
    });
    await dlg.updateComplete;
    expect(refreshEvents.events).toHaveLength(1);
    expect(query(dlg, "progress")).not.toBeNull();
  });

  it("supports broadcast mode, live countdown ticking, active Escape blocking, minimize, cancel, and error handling", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-30T12:00:10Z"));

    const runningSnap = makeGatewayPairingPayload({
      status: "running",
      mode: "broadcast",
      series_choice: "auto",
      current_pass: 1,
      total_passes: 2,
      slave: 4,
      started_at: "2026-12-30T12:00:00Z",
      expires_at_utc: "2026-12-30T12:00:45Z",
    });
    const cancelledSnap = makeGatewayPairingPayload({ status: "cancelled", slave: 4 });
    let failNext = false;
    const callWS = mockCallWS(async (msg) => {
      if (failNext) throw new Error("Gateway busy");
      if (msg.type === "meltem_ventilation/start_unit_pairing") return runningSnap;
      if (msg.type === "meltem_ventilation/cancel_unit_pairing") return cancelledSnap;
      return runningSnap;
    });

    const dlg = mountDialog({
      hass: makeMockHass({ callWS }),
      entryId: null,
      open: true,
    });
    const closeEvents = captureEvents(dlg, "mv-pairing-close");
    await dlg.updateComplete;

    // Switch to Broadcast mode (hides code input) and proceed directly to Step 2.
    const modeBtns = queryAll<HTMLButtonElement>(dlg, ".mv-pd-mode-group .mv-seg-btn");
    modeBtns[1].click();
    await dlg.updateComplete;
    expect(query(dlg, "#mv-pd-code")).toBeNull();
    // Toggle back to P2P and back to Broadcast to cover both mode button handlers.
    modeBtns[0].click();
    await dlg.updateComplete;
    expect(query(dlg, "#mv-pd-code")).not.toBeNull();
    modeBtns[1].click();
    await dlg.updateComplete;

    mustQuery<HTMLFormElement>(dlg, "form").dispatchEvent(
      new Event("submit", { cancelable: true }),
    );
    await dlg.updateComplete;

    // Simulate start_unit_pairing error -> dismissible error alert appears.
    failNext = true;
    mustQuery<HTMLButtonElement>(dlg, ".mv-dialog-actions .mv-btn-primary").click();
    await vi.waitFor(() => {
      expect(mustQuery(dlg, ".mv-error-box").textContent).toContain("Gateway busy");
    });
    mustQuery<HTMLButtonElement>(dlg, ".mv-error-box .mv-retry-btn").click();
    await dlg.updateComplete;
    expect(query(dlg, ".mv-error-box")).toBeNull();

    // Start succeeds -> Step 3 shows Pass 1 auto label, determinate 45 s pass progress, and countdown.
    failNext = false;
    mustQuery<HTMLButtonElement>(dlg, ".mv-dialog-actions .mv-btn-primary").click();
    await vi.waitFor(() => {
      expect(mustQuery(dlg, ".mv-pd-countdown").textContent).toContain("35 s remaining");
    });
    expect(mustQuery(dlg, ".mv-pd-body .mv-pd-hint").textContent).toContain("Pass 1 of 2");
    expect(mustQuery<HTMLProgressElement>(dlg, "progress").max).toBe(45);
    expect(mustQuery<HTMLProgressElement>(dlg, "progress").value).toBe(10);

    // Advance 5 seconds -> live countdown updates.
    vi.advanceTimersByTime(5_000);
    await dlg.updateComplete;
    expect(mustQuery(dlg, ".mv-pd-countdown").textContent).toContain("30 s remaining");

    // Pass 2 auto label and verifying indeterminate progress.
    dlg.pairing = makeGatewayPairingPayload({
      ...runningSnap,
      current_pass: 2,
    });
    await dlg.updateComplete;
    expect(mustQuery(dlg, ".mv-pd-body .mv-pd-hint").textContent).toContain("Pass 2 of 2");

    dlg.pairing = makeGatewayPairingPayload({
      ...runningSnap,
      status: "verifying",
      expires_at_utc: null,
    });
    await dlg.updateComplete;
    expect(mustQuery(dlg, ".mv-pd-body .mv-pd-hint").textContent).toContain(
      "Radio link established",
    );
    expect(mustQuery<HTMLProgressElement>(dlg, "progress").hasAttribute("value")).toBe(false);

    // Escape (@cancel) is prevented while active and reveals guidance notice.
    const nativeDialog = mustQuery<HTMLDialogElement>(dlg, "dialog.mv-pd-dialog");
    const cancelEv = new Event("cancel", { cancelable: true });
    nativeDialog.dispatchEvent(cancelEv);
    await dlg.updateComplete;
    expect(cancelEv.defaultPrevented).toBe(true);
    expect(mustQuery(dlg, "#mv-pd-active-notice").textContent).toContain("Minimize");

    // Cancel pairing error path, then success path.
    failNext = true;
    mustQuery<HTMLButtonElement>(dlg, ".mv-dialog-actions .mv-btn-secondary.is-danger").click();
    await vi.waitFor(() => {
      expect(mustQuery(dlg, ".mv-error-box").textContent).toContain("Gateway busy");
    });

    failNext = false;
    mustQuery<HTMLButtonElement>(dlg, ".mv-dialog-actions .mv-btn-secondary.is-danger").click();
    await vi.waitFor(() => {
      expect(mustQuery(dlg, ".mv-pd-status-row").textContent).toContain("Cancelled");
    });

    // Minimize while active vs Close when inactive.
    dlg.pairing = makeGatewayPairingPayload({
      ...runningSnap,
      series_choice: "m_wrg_s",
      total_passes: 1,
    });
    await dlg.updateComplete;
    expect(mustQuery(dlg, ".mv-pd-body .mv-pd-hint").textContent).toContain("M-WRG-S");
    // Top-right minimize button closes dialog while active.
    mustQuery<HTMLButtonElement>(dlg, ".mv-pd-close-btn").click();
    await dlg.updateComplete;
    expect(nativeDialog.open).toBe(false);
    expect(closeEvents.events.length).toBeGreaterThanOrEqual(1);
  });

  it("handles failure retry, power_cycle_retry_s pre-lock, Step 4 save & undo, and clean teardown", async () => {
    let failComplete = false;
    let failUndo = false;
    const callWS = mockCallWS(async (msg) => {
      if (msg.type === "meltem_ventilation/complete_unit_pairing") {
        if (failComplete) throw new Error("Profile rejected");
        return { unit_key: "slave_6", slave: 6, name: "Office", reloading: true };
      }
      if (msg.type === "meltem_ventilation/unbind_unit") {
        if (failUndo) throw new Error("Unbind error");
        return { slave: 6, removed_from_ha: false, reloading: false };
      }
      return makeGatewayPairingPayload({ status: "awaiting_completion", slave: 6 });
    });

    // Rehydrate directly onto Step 3 running in broadcast mode, then fail with power_cycle_retry_s.
    const dlg = mountDialog({
      hass: makeMockHass({ callWS }),
      pairing: makeGatewayPairingPayload({
        status: "running",
        mode: "broadcast",
        series_choice: "auto",
        current_pass: 1,
        total_passes: 2,
        slave: 6,
      }),
      open: true,
    });
    const completedEvents = captureEvents<PairingCompletedEventDetail>(dlg, "mv-pairing-completed");
    const undoneEvents = captureEvents(dlg, "mv-pairing-undone");
    await dlg.updateComplete;

    // Transition to failed with power_cycle_retry_s (broadcast mode retries directly onto Step 2).
    dlg.pairing = makeGatewayPairingPayload({
      status: "failed",
      mode: "broadcast",
      series_choice: "auto",
      error_code: "power_cycle_retry_s",
      slave: 6,
    });
    await dlg.updateComplete;
    expect(mustQuery(dlg, ".mv-alert-row").textContent).toContain("M-WRG-S");
    const retrySBtn = mustQuery<HTMLButtonElement>(dlg, ".mv-dialog-actions .mv-btn-primary");
    expect(retrySBtn.textContent).toContain("Retry as M-WRG-S");
    retrySBtn.click();
    await dlg.updateComplete;
    expect(mustQuery(dlg, ".mv-alert-row").textContent).toContain("Power-cycle M-WRG-S");

    // Standard retry for non-power_cycle_retry_s error in broadcast mode goes to Step 2.
    dlg.pairing = makeGatewayPairingPayload({ status: "running", mode: "broadcast", slave: 6 });
    await dlg.updateComplete;
    dlg.pairing = makeGatewayPairingPayload({
      status: "failed",
      mode: "broadcast",
      series_choice: "m_wrg_ii",
      error_code: "no_answer",
      slave: 6,
    });
    await dlg.updateComplete;
    mustQuery<HTMLButtonElement>(dlg, ".mv-dialog-actions .mv-btn-primary").click();
    await dlg.updateComplete;
    expect(query(dlg, ".mv-pd-instructions")).not.toBeNull();

    // Multi-tab rehydration onto Step 4 (awaiting_completion) with detected M-WRG-S + FW + build date.
    dlg.pairing = makeGatewayPairingPayload({
      status: "awaiting_completion",
      slave: 6,
      detected_series: "m_wrg_s",
      sw_version: 2584,
      sw_build_date: "2022-12-07",
    });
    await dlg.updateComplete;
    expect(mustQuery(dlg, ".mv-pd-subheading").textContent).toContain("#6");
    const profileSelect = mustQuery<HTMLSelectElement>(dlg, "#mv-pd-profile");
    const optionValues = Array.from(profileSelect.options).map((o) => o.value);
    expect(optionValues).toEqual(["s_plain", "s_f", "s_fc"]);
    expect(profileSelect.value).toBe("s_plain");

    // Submit with empty name triggers inline validation error.
    const nameInput = mustQuery<HTMLInputElement>(dlg, "#mv-pd-name");
    nameInput.dispatchEvent(new Event("blur"));
    mustQuery<HTMLFormElement>(dlg, "form").dispatchEvent(
      new Event("submit", { cancelable: true }),
    );
    await dlg.updateComplete;
    expect(nameInput.getAttribute("aria-invalid")).toBe("true");
    expect(mustQuery(dlg, "#mv-pd-name-err").textContent).toContain("Enter a name");

    // Fill name & pick profile; test error then success.
    nameInput.value = "  Office  ";
    nameInput.dispatchEvent(new Event("input"));
    profileSelect.value = "s_fc";
    profileSelect.dispatchEvent(new Event("change"));
    await dlg.updateComplete;

    failComplete = true;
    mustQuery<HTMLFormElement>(dlg, "form").dispatchEvent(
      new Event("submit", { cancelable: true }),
    );
    await vi.waitFor(() => {
      expect(mustQuery(dlg, ".mv-error-box").textContent).toContain("Profile rejected");
    });

    failComplete = false;
    mustQuery<HTMLFormElement>(dlg, "form").dispatchEvent(
      new Event("submit", { cancelable: true }),
    );
    await vi.waitFor(() => {
      expect(completedEvents.events).toEqual([
        { unitKey: "slave_6", slave: 6, name: "Office", reloading: true },
      ]);
    });

    // Re-open on Step 4 (M-WRG-II without build date) and test Undo pairing error + success.
    dlg.open = false;
    await dlg.updateComplete;
    dlg.pairing = makeGatewayPairingPayload({
      status: "awaiting_completion",
      slave: 6,
      detected_series: "m_wrg_ii",
      sw_version: 2326,
      sw_build_date: null,
    });
    dlg.open = true;
    await dlg.updateComplete;
    expect(mustQuery(dlg, ".mv-pd-chip-row").textContent).toContain("2326");

    failUndo = true;
    mustQuery<HTMLButtonElement>(dlg, ".mv-dialog-actions .mv-btn-secondary.is-danger").click();
    await vi.waitFor(() => {
      expect(mustQuery(dlg, ".mv-error-box").textContent).toContain("Unbind error");
    });

    failUndo = false;
    mustQuery<HTMLButtonElement>(dlg, ".mv-dialog-actions .mv-btn-secondary.is-danger").click();
    await vi.waitFor(() => {
      expect(undoneEvents.events).toHaveLength(1);
    });
    expect(callWS).toHaveBeenCalledWith({
      type: "meltem_ventilation/unbind_unit",
      slave: 6,
      remove_from_ha: false,
      entry_id: "e1",
      language: "en",
    });

    // Close button on Step 1 via requestClose fallback & disconnect cleanup.
    dlg.pairing = null;
    dlg.open = true;
    await dlg.updateComplete;
    const nativeDialog = mustQuery<HTMLDialogElement>(dlg, "dialog.mv-pd-dialog");
    expect(nativeDialog.open).toBe(true);
    const reqCloseSpy = vi.fn(() => nativeDialog.close());
    Object.defineProperty(nativeDialog, "requestClose", {
      value: reqCloseSpy,
      configurable: true,
    });
    mustQuery<HTMLButtonElement>(dlg, ".mv-pd-close-btn").click();
    await dlg.updateComplete;
    expect(reqCloseSpy).toHaveBeenCalledTimes(1);

    // Open again and remove from DOM to verify disconnectedCallback closes cleanly.
    dlg.open = false;
    await dlg.updateComplete;
    dlg.open = true;
    await dlg.updateComplete;
    expect(nativeDialog.open).toBe(true);
    dlg.remove();
    expect(nativeDialog.open).toBe(false);
  });

  it("covers Step 1 Cancel, Step 3 Minimize/Close/M-WRG-II pass, non-active Escape, and disconnect/missing-hass guards", async () => {
    const startDeferred = createDeferred<GatewayPairingPayload>();
    const cancelDeferred = createDeferred<GatewayPairingPayload>();
    const completeDeferred = createDeferred<{
      unit_key: string;
      slave: number;
      name: string;
      reloading: boolean;
    }>();
    const undoDeferred = createDeferred<unknown>();

    const callWS = mockCallWS((msg) => {
      if (msg.type === "meltem_ventilation/start_unit_pairing") return startDeferred.promise;
      if (msg.type === "meltem_ventilation/cancel_unit_pairing") return cancelDeferred.promise;
      if (msg.type === "meltem_ventilation/complete_unit_pairing") return completeDeferred.promise;
      if (msg.type === "meltem_ventilation/unbind_unit") return undoDeferred.promise;
      return Promise.resolve(makeGatewayPairingPayload());
    });

    // Step 1 Cancel button closes dialog via _requestCloseDialog.
    const dlg = mountDialog({
      hass: makeMockHass({ callWS }),
      pairing: null,
      open: true,
      serverClockOffsetMs: Number.NaN,
    });
    const closeEvents = captureEvents(dlg, "mv-pairing-close");
    await dlg.updateComplete;
    const nativeDialog = mustQuery<HTMLDialogElement>(dlg, "dialog.mv-pd-dialog");

    // Non-active Escape (@cancel) is NOT prevented.
    const idleCancel = new Event("cancel", { cancelable: true });
    nativeDialog.dispatchEvent(idleCancel);
    expect(idleCancel.defaultPrevented).toBe(false);

    // Step 1 Cancel button closes dialog.
    mustQuery<HTMLButtonElement>(dlg, ".mv-dialog-actions .mv-btn-secondary").click();
    await dlg.updateComplete;
    expect(nativeDialog.open).toBe(false);
    expect(closeEvents.events).toHaveLength(1);

    // Re-open on Step 3 single-pass M-WRG-II -> click Step 3 Minimize button.
    dlg.open = false;
    await dlg.updateComplete;
    dlg.pairing = makeGatewayPairingPayload({
      status: "running",
      mode: "p2p",
      series_choice: "m_wrg_ii",
      current_pass: 1,
      total_passes: 1,
      slave: 4,
    });
    dlg.open = true;
    await dlg.updateComplete;
    expect(mustQuery(dlg, ".mv-pd-body .mv-pd-hint").textContent).toContain("M-WRG-II");
    mustQuery<HTMLButtonElement>(
      dlg,
      ".mv-dialog-actions .mv-btn-secondary:not(.is-danger)",
    ).click();
    await dlg.updateComplete;
    expect(nativeDialog.open).toBe(false);

    // Step 3 failed -> click Step 3 Start over button resets to Step 1; header close button closes.
    dlg.open = false;
    await dlg.updateComplete;
    dlg.pairing = makeGatewayPairingPayload({ status: "running", slave: 4 });
    dlg.open = true;
    await dlg.updateComplete;
    dlg.pairing = makeGatewayPairingPayload({
      status: "failed",
      error_code: "timeout",
      slave: 4,
    });
    await dlg.updateComplete;
    mustQuery<HTMLButtonElement>(dlg, '[data-action="start-over"]').click();
    await dlg.updateComplete;
    expect(query(dlg, "#mv-pd-code")).not.toBeNull();
    mustQuery<HTMLButtonElement>(dlg, ".mv-pd-close-btn").click();
    await dlg.updateComplete;
    expect(nativeDialog.open).toBe(false);

    // Direct open with awaiting_completion + null slave/series + null hass guards.
    dlg.open = false;
    await dlg.updateComplete;
    dlg.hass = null;
    dlg.pairing = makeGatewayPairingPayload({
      status: "awaiting_completion",
      slave: 4,
      detected_series: null,
      sw_version: null,
      sw_build_date: null,
    });
    dlg.open = true;
    await dlg.updateComplete;
    const nameInput = mustQuery<HTMLInputElement>(dlg, "#mv-pd-name");
    nameInput.value = "Guest";
    nameInput.dispatchEvent(new Event("input"));
    mustQuery<HTMLFormElement>(dlg, "form").dispatchEvent(
      new Event("submit", { cancelable: true }),
    );
    mustQuery<HTMLButtonElement>(dlg, ".mv-dialog-actions .mv-btn-secondary.is-danger").click();
    await dlg.updateComplete;
    expect(callWS).not.toHaveBeenCalled();

    // Disconnect mid-flight on start, cancel, complete, and undo rejects/resolves cleanly.
    const dlgStart = mountDialog({
      hass: makeMockHass({ callWS }),
      pairing: makeGatewayPairingPayload(),
      open: true,
    });
    await dlgStart.updateComplete;
    queryAll<HTMLButtonElement>(dlgStart, ".mv-pd-mode-group .mv-seg-btn")[1].click();
    await dlgStart.updateComplete;
    mustQuery<HTMLFormElement>(dlgStart, "form").dispatchEvent(
      new Event("submit", { cancelable: true }),
    );
    await dlgStart.updateComplete;
    mustQuery<HTMLButtonElement>(dlgStart, ".mv-dialog-actions .mv-btn-primary").click();
    dlgStart.remove();
    startDeferred.resolve(makeGatewayPairingPayload({ status: "awaiting_completion", slave: 4 }));
    await Promise.resolve();

    const dlgCancel = mountDialog({
      hass: makeMockHass({ callWS }),
      pairing: makeGatewayPairingPayload({ status: "running", slave: 4 }),
      open: true,
    });
    await dlgCancel.updateComplete;
    mustQuery<HTMLButtonElement>(
      dlgCancel,
      ".mv-dialog-actions .mv-btn-secondary.is-danger",
    ).click();
    dlgCancel.remove();
    cancelDeferred.reject(new Error("late cancel"));
    await Promise.resolve();

    const dlgComplete = mountDialog({
      hass: makeMockHass({ callWS }),
      pairing: makeGatewayPairingPayload({ status: "awaiting_completion", slave: 4 }),
      open: true,
    });
    await dlgComplete.updateComplete;
    const cName = mustQuery<HTMLInputElement>(dlgComplete, "#mv-pd-name");
    cName.value = "Den";
    cName.dispatchEvent(new Event("input"));
    mustQuery<HTMLFormElement>(dlgComplete, "form").dispatchEvent(
      new Event("submit", { cancelable: true }),
    );
    dlgComplete.remove();
    completeDeferred.reject(new Error("late complete"));
    await Promise.resolve();

    const dlgUndo = mountDialog({
      hass: makeMockHass({ callWS }),
      pairing: makeGatewayPairingPayload({ status: "awaiting_completion", slave: 4 }),
      open: true,
    });
    await dlgUndo.updateComplete;
    mustQuery<HTMLButtonElement>(dlgUndo, ".mv-dialog-actions .mv-btn-secondary.is-danger").click();
    dlgUndo.remove();
    undoDeferred.reject(new Error("late undo"));
    await Promise.resolve();
    await Promise.resolve();

    // Missing hass on Step 2 start & Step 3 cancel, plus disconnect on start-reject / cancel-resolve / complete-resolve / undo-resolve & entryId=null.
    const dlgNull = mountDialog({
      hass: null,
      pairing: makeGatewayPairingPayload(),
      open: true,
    });
    await dlgNull.updateComplete;
    queryAll<HTMLButtonElement>(dlgNull, ".mv-pd-mode-group .mv-seg-btn")[1].click();
    await dlgNull.updateComplete;
    mustQuery<HTMLFormElement>(dlgNull, "form").dispatchEvent(
      new Event("submit", { cancelable: true }),
    );
    await dlgNull.updateComplete;
    mustQuery<HTMLButtonElement>(dlgNull, ".mv-dialog-actions .mv-btn-primary").click();
    dlgNull.pairing = makeGatewayPairingPayload({ status: "running", slave: 4 });
    await dlgNull.updateComplete;
    mustQuery<HTMLButtonElement>(dlgNull, ".mv-dialog-actions .mv-btn-secondary.is-danger").click();
    await dlgNull.updateComplete;
    dlgNull.remove();

    const startErrDef = createDeferred<GatewayPairingPayload>();
    const cancelOkDef = createDeferred<GatewayPairingPayload>();
    const completeOkDef = createDeferred<{
      unit_key: string;
      slave: number;
      name: string;
      reloading: boolean;
    }>();
    const undoOkDef = createDeferred<unknown>();
    const callWS2 = mockCallWS((msg) => {
      if (msg.type === "meltem_ventilation/start_unit_pairing") return startErrDef.promise;
      if (msg.type === "meltem_ventilation/cancel_unit_pairing") return cancelOkDef.promise;
      if (msg.type === "meltem_ventilation/complete_unit_pairing") return completeOkDef.promise;
      if (msg.type === "meltem_ventilation/unbind_unit") return undoOkDef.promise;
      return Promise.resolve(makeGatewayPairingPayload());
    });

    const d1 = mountDialog({ hass: makeMockHass({ callWS: callWS2 }), entryId: null, open: true });
    await d1.updateComplete;
    queryAll<HTMLButtonElement>(d1, ".mv-pd-mode-group .mv-seg-btn")[1].click();
    await d1.updateComplete;
    mustQuery<HTMLFormElement>(d1, "form").dispatchEvent(new Event("submit", { cancelable: true }));
    await d1.updateComplete;
    mustQuery<HTMLButtonElement>(d1, ".mv-dialog-actions .mv-btn-primary").click();
    d1.remove();
    startErrDef.reject(new Error("late start err"));

    const d2 = mountDialog({
      hass: makeMockHass({ callWS: callWS2 }),
      entryId: null,
      pairing: makeGatewayPairingPayload({ status: "running", slave: 4 }),
      open: true,
    });
    await d2.updateComplete;
    mustQuery<HTMLButtonElement>(d2, ".mv-dialog-actions .mv-btn-secondary.is-danger").click();
    d2.remove();
    cancelOkDef.resolve(makeGatewayPairingPayload({ status: "cancelled", slave: 4 }));

    const d3 = mountDialog({
      hass: makeMockHass({ callWS: callWS2 }),
      entryId: null,
      pairing: makeGatewayPairingPayload({ status: "awaiting_completion", slave: 4 }),
      open: true,
    });
    await d3.updateComplete;
    const d3Name = mustQuery<HTMLInputElement>(d3, "#mv-pd-name");
    d3Name.value = "Attic";
    d3Name.dispatchEvent(new Event("input"));
    mustQuery<HTMLFormElement>(d3, "form").dispatchEvent(new Event("submit", { cancelable: true }));
    d3.remove();
    completeOkDef.resolve({ unit_key: "slave_4", slave: 4, name: "", reloading: true });

    const d4 = mountDialog({
      hass: makeMockHass({ callWS: callWS2 }),
      entryId: null,
      pairing: makeGatewayPairingPayload({ status: "awaiting_completion", slave: 4 }),
      open: true,
    });
    await d4.updateComplete;
    mustQuery<HTMLButtonElement>(d4, ".mv-dialog-actions .mv-btn-secondary.is-danger").click();
    d4.remove();
    undoOkDef.resolve({ slave: 4, removed_from_ha: false, reloading: false });

    // Connected complete with empty server name falls back to cleaned input name, with entryId=null.
    const d5 = mountDialog({
      hass: makeMockHass({
        callWS: mockCallWS(async () => ({
          unit_key: "slave_4",
          slave: 4,
          name: "",
          reloading: false,
        })),
      }),
      entryId: null,
      pairing: makeGatewayPairingPayload({ status: "awaiting_completion", slave: 4 }),
      open: true,
    });
    const d5Completed = captureEvents<PairingCompletedEventDetail>(d5, "mv-pairing-completed");
    await d5.updateComplete;
    const d5Name = mustQuery<HTMLInputElement>(d5, "#mv-pd-name");
    d5Name.value = "Kitchen";
    d5Name.dispatchEvent(new Event("input"));
    mustQuery<HTMLFormElement>(d5, "form").dispatchEvent(new Event("submit", { cancelable: true }));
    await vi.waitFor(() => {
      expect(d5Completed.events).toEqual([
        { unitKey: "slave_4", slave: 4, name: "Kitchen", reloading: false },
      ]);
    });
    d5.remove();
  });

  it("preserves minimized/multi-tab pairing failures on reopen, hydrates mode/series, handles P2P retry without cached code, manages step focus, and shares Escape notice while submitting", async () => {
    const startDeferred = createDeferred<GatewayPairingPayload>();
    const callWS = mockCallWS((msg) => {
      if (msg.type === "meltem_ventilation/start_unit_pairing") return startDeferred.promise;
      return Promise.resolve(makeGatewayPairingPayload());
    });

    // 1. Fresh/second-tab reopen with unacknowledged P2P power_cycle_retry_s failure -> lands on Step 3.
    const failedP2p = makeGatewayPairingPayload({
      status: "failed",
      mode: "p2p",
      series_choice: "auto",
      error_code: "power_cycle_retry_s",
      slave: 5,
      started_at: "2026-12-30T12:00:00Z",
      finished_at: "2026-12-30T12:00:30Z",
    });
    const dlg = mountDialog({
      hass: makeMockHass({ callWS }),
      pairing: failedP2p,
      open: true,
    });
    const ackEvents = captureEvents<{ failureKey: string }>(dlg, "mv-pairing-failure-acknowledged");
    await dlg.updateComplete;

    // Lands directly on Step 3 showing localized error, Start over, and Retry as M-WRG-S with focus on Retry.
    expect(mustQuery(dlg, ".mv-alert-row").textContent).toContain("M-WRG-S");
    const retryBtn = mustQuery<HTMLButtonElement>(dlg, '[data-action="retry"]');
    expect(retryBtn.textContent).toContain("Retry as M-WRG-S");
    expect(dlg.shadowRoot?.activeElement).toBe(retryBtn);

    // P2P Retry without cached code routes cleanly to Step 1 keeping M-WRG-S & retry guidance visible.
    retryBtn.click();
    await dlg.updateComplete;
    const codeInput = mustQuery<HTMLInputElement>(dlg, "#mv-pd-code");
    expect(dlg.shadowRoot?.activeElement).toBe(codeInput);
    expect(mustQuery(dlg, ".mv-alert-row").textContent).toContain("Power-cycle M-WRG-S");

    // Re-enter valid code -> Step 2 retains M-WRG-S retry guidance and focuses primary Start button.
    codeInput.value = "VMD-22RES22?R0A1B2C";
    codeInput.dispatchEvent(new Event("input"));
    mustQuery<HTMLFormElement>(dlg, "form").dispatchEvent(
      new Event("submit", { cancelable: true }),
    );
    await dlg.updateComplete;
    expect(mustQuery(dlg, ".mv-alert-row").textContent).toContain("Power-cycle M-WRG-S");
    const startBtn = mustQuery<HTMLButtonElement>(dlg, ".mv-dialog-actions .mv-btn-primary");
    expect(dlg.shadowRoot?.activeElement).toBe(startBtn);

    // Press Escape while submitting on Step 2 -> shared #mv-pd-active-notice is rendered outside Step 3!
    startBtn.click();
    await dlg.updateComplete;
    const nativeDialog = mustQuery<HTMLDialogElement>(dlg, "dialog.mv-pd-dialog");
    const submitCancelEv = new Event("cancel", { cancelable: true });
    nativeDialog.dispatchEvent(submitCancelEv);
    await dlg.updateComplete;
    expect(submitCancelEv.defaultPrevented).toBe(true);
    expect(mustQuery(dlg, "#mv-pd-active-notice").textContent).toContain("Minimize");

    // Resolve start -> moves to Step 3 with focus on Minimize button.
    startDeferred.resolve(
      makeGatewayPairingPayload({
        status: "running",
        mode: "p2p",
        series_choice: "m_wrg_s",
        current_pass: 1,
        total_passes: 1,
        slave: 5,
      }),
    );
    await vi.waitFor(() => {
      expect(query(dlg, '[data-action="minimize"]')).not.toBeNull();
    });
    await dlg.updateComplete;
    expect(dlg.shadowRoot?.activeElement).toBe(mustQuery(dlg, '[data-action="minimize"]'));

    // Minimize while running -> fail in background -> reopen lands on Step 3 showing localized binding_error_102.
    mustQuery<HTMLButtonElement>(dlg, '[data-action="minimize"]').click();
    await dlg.updateComplete;
    dlg.open = false;
    await dlg.updateComplete;
    const bgFailure = makeGatewayPairingPayload({
      status: "failed",
      mode: "broadcast",
      series_choice: "m_wrg_s",
      error_code: "binding_error_102",
      slave: 5,
      started_at: "2026-12-30T12:01:00Z",
      finished_at: "2026-12-30T12:01:20Z",
    });
    dlg.pairing = bgFailure;
    dlg.open = true;
    await dlg.updateComplete;
    expect(mustQuery(dlg, ".mv-alert-row").textContent).toContain("All 15 unit slots");

    // Start over acknowledges failure, emits event, and resets to Step 1; closing + reopening starts fresh on Step 1.
    mustQuery<HTMLButtonElement>(dlg, '[data-action="start-over"]').click();
    await dlg.updateComplete;
    expect(ackEvents.events).toHaveLength(1);
    expect(query(dlg, "#mv-pd-code")).not.toBeNull();

    dlg.open = false;
    await dlg.updateComplete;
    dlg.open = true;
    await dlg.updateComplete;
    expect(query(dlg, "#mv-pd-code")).not.toBeNull();

    // Non-power_cycle_retry_s P2P failure without cached code -> Retry routes to Step 1 (not stuck on Step 2).
    const dlgP2p = mountDialog({
      hass: makeMockHass({ callWS }),
      pairing: makeGatewayPairingPayload({
        status: "failed",
        mode: "p2p",
        series_choice: "m_wrg_ii",
        error_code: "binding_error_105",
        slave: 5,
        started_at: "2026-12-30T12:02:00Z",
        finished_at: "2026-12-30T12:02:10Z",
      }),
      open: true,
    });
    await dlgP2p.updateComplete;
    expect(mustQuery(dlgP2p, ".mv-alert-row").textContent).toContain("serial number");
    mustQuery<HTMLButtonElement>(dlgP2p, '[data-action="retry"]').click();
    await dlgP2p.updateComplete;
    expect(query(dlgP2p, "#mv-pd-code")).not.toBeNull();
    expect(query(dlgP2p, ".mv-alert-row")).toBeNull();

    // Step 1 focus in Broadcast mode focuses active mode button.
    queryAll<HTMLButtonElement>(dlgP2p, ".mv-pd-mode-group .mv-seg-btn")[1].click();
    await dlgP2p.updateComplete;
    mustQuery<HTMLFormElement>(dlgP2p, "form").dispatchEvent(
      new Event("submit", { cancelable: true }),
    );
    await dlgP2p.updateComplete;
    mustQuery<HTMLButtonElement>(dlgP2p, ".mv-dialog-actions .mv-btn-secondary").click();
    await dlgP2p.updateComplete;
    expect(dlgP2p.shadowRoot?.activeElement?.classList.contains("is-active")).toBe(true);

    // Start over on cancelled (non-failed) state resets without emitting failure-acknowledged,
    // and Retry with null mode/series falls back to current dialog mode cleanly.
    dlgP2p.pairing = makeGatewayPairingPayload({
      status: "running",
      mode: null,
      series_choice: null,
      slave: 5,
    });
    await dlgP2p.updateComplete;
    dlgP2p.pairing = makeGatewayPairingPayload({
      status: "cancelled",
      mode: null,
      series_choice: null,
      slave: 5,
    });
    await dlgP2p.updateComplete;
    expect(dlgP2p.shadowRoot?.activeElement).toBe(mustQuery(dlgP2p, '[data-action="retry"]'));
    mustQuery<HTMLButtonElement>(dlgP2p, '[data-action="retry"]').click();
    await dlgP2p.updateComplete;
    expect(query(dlgP2p, ".mv-pd-instructions")).not.toBeNull();

    dlgP2p.pairing = makeGatewayPairingPayload({
      status: "running",
      mode: null,
      series_choice: null,
      slave: 5,
    });
    await dlgP2p.updateComplete;
    dlgP2p.pairing = makeGatewayPairingPayload({
      status: "cancelled",
      mode: null,
      series_choice: null,
      slave: 5,
    });
    await dlgP2p.updateComplete;
    mustQuery<HTMLButtonElement>(dlgP2p, '[data-action="start-over"]').click();
    await dlgP2p.updateComplete;
    expect(query(dlgP2p, "#mv-pd-code")).not.toBeNull();

    dlgP2p.remove();
    dlg.remove();
  });

  it("accepts 2D DataMatrix control characters in Step 1 and sends a sanitized pairing_code in start_unit_pairing", async () => {
    const startSnap = makeGatewayPairingPayload({
      status: "running",
      mode: "p2p",
      series_choice: "auto",
      current_pass: 1,
      total_passes: 2,
      slave: 4,
    });
    const callWS = mockCallWS(async () => startSnap);
    const dlg = mountDialog({
      hass: makeMockHass({ callWS }),
      open: true,
    });
    await dlg.updateComplete;

    const codeInput = mustQuery<HTMLInputElement>(dlg, "#mv-pd-code");
    codeInput.value = "VMD-22RES22?R00FF11\x1d\t";
    codeInput.dispatchEvent(new Event("input"));
    await dlg.updateComplete;

    expect(codeInput.getAttribute("aria-invalid")).toBe("false");
    expect(mustQuery(dlg, "#mv-pd-code-feedback").textContent).toContain("M-WRG-S");
    expect(mustQuery(dlg, "#mv-pd-code-feedback").textContent).toContain("R00FF11");

    // Step 1 submits cleanly to Step 2.
    mustQuery<HTMLFormElement>(dlg, "form").dispatchEvent(
      new Event("submit", { cancelable: true }),
    );
    await dlg.updateComplete;
    expect(query(dlg, ".mv-pd-instructions")).not.toBeNull();

    // Step 2 starts pairing with ASCII control characters stripped before WS submission.
    mustQuery<HTMLButtonElement>(dlg, ".mv-dialog-actions .mv-btn-primary").click();
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledWith({
        type: "meltem_ventilation/start_unit_pairing",
        mode: "p2p",
        pairing_code: "VMD-22RES22?R00FF11",
        series: "auto",
        entry_id: "e1",
        language: "en",
      });
    });

    dlg.remove();
  });
});
