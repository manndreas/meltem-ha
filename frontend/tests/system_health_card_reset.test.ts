import { describe, expect, it, vi } from "vitest";

import { MeltemSystemHealthCard } from "../src/cards/system_health/system-health-card.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  makeSystemHealthPayload as makePayload,
  makeSystemHealthUnit as makeUnit,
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
} from "./helpers/system_health.ts";

defineElementOnce(CARD_TAG, MeltemSystemHealthCard);

describe("MeltemSystemHealthCard cumulative counter reset", () => {
  it("displays enabled cumulative counters and confirms or cancels counter reset via button.press", async () => {
    let shouldFail = false;
    const callService = mockCallService(async () => {
      if (shouldFail) throw new Error("Reset failed");
    });
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");

    const payload = makePayload({
      cumulative: makeResetCumulative({
        period_started_at: "2026-12-20T10:00:00Z",
        modbus_attempts_total: 4520,
        modbus_failures_total: 3,
        link_recycles_total: 0,
        failed_read_groups_total: 1,
        write_issues_total: 0,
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

    const card = mountHealthCard(
      { show_header: true, default_expand_diagnostics: true },
      makeMockHass({ callWS: async () => payload, callService }),
    );

    await vi.waitFor(() => {
      expect(queryAll(card, ".sh-cum-grid .mv-kpi-tile")).toHaveLength(5);
    });
    expect(mustQuery(card, ".sh-cum-grid .mv-kpi-val").textContent?.trim()).toBe("4,520");

    // Opening and cancelling confirm bar must not invoke service.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    expect(query(card, ".mv-confirm-bar")).not.toBeNull();

    mustQuery<HTMLButtonElement>(card, ".sh-confirm-cancel").click();
    await card.updateComplete;
    expect(query(card, ".mv-confirm-bar")).toBeNull();
    expect(callService).not.toHaveBeenCalled();

    // Confirming calls button.press, closes confirm bar, and emits success toast.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-confirm-submit").click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "button",
        "press",
        {},
        { entity_id: "button.gw_reset" },
      );
      expect(query(card, ".mv-confirm-bar")).toBeNull();
    });
    expect(toasts.events.map((e) => e.message)).toEqual(["Cumulative diagnostic counters reset"]);

    // Persistent reset-error live region is mounted empty prior to any error.
    const resetErrorRegion = mustQuery(card, '.sh-reset-error[role="alert"]');
    expect(resetErrorRegion.classList.contains("is-empty")).toBe(true);

    // Failure keeps confirm bar open, re-enables submit button, emits error toast, and shows inline dismissible error box.
    toasts.clear();
    shouldFail = true;
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    const submitBtn = mustQuery<HTMLButtonElement>(card, ".sh-confirm-submit");
    submitBtn.click();
    await vi.waitFor(() => {
      expect(toasts.events.map((e) => e.message)).toEqual(["Reset failed"]);
      expect(resetErrorRegion.classList.contains("is-empty")).toBe(false);
    });
    await card.updateComplete;
    expect(callService).toHaveBeenCalledTimes(2);
    expect(query(card, ".mv-confirm-bar")).not.toBeNull();
    expect(mustQuery<HTMLButtonElement>(card, ".sh-confirm-submit").disabled).toBe(false);
    const inlineErrorBox = mustQuery(resetErrorRegion, ".mv-error-box");
    expect(inlineErrorBox.textContent).toContain("Reset failed");

    // Dismissing inline reset error closes it cleanly and restores focus onto confirm bar when focused inside error box.
    const dismissBtn = mustQuery<HTMLButtonElement>(inlineErrorBox, ".mv-retry-btn");
    expect(dismissBtn.getAttribute("aria-label")).toBe("Close");
    expect(dismissBtn.querySelector('ha-icon[icon="mdi:close"]')).not.toBeNull();
    dismissBtn.focus();
    dismissBtn.click();
    await card.updateComplete;
    expect(resetErrorRegion.classList.contains("is-empty")).toBe(true);
    expect(query(resetErrorRegion, ".mv-error-box")).toBeNull();
    await settle(card);
    expect(card.shadowRoot?.activeElement?.classList.contains("sh-confirm-submit")).toBe(true);
  });

  it("supports Escape/focus on reset confirm, pending double-click guard, and fallback refresh on reset", async () => {
    const pendingReset = createDeferred<void>();
    const callService = mockCallService(() => pendingReset.promise);
    const callWS = mockCallWS(async () =>
      makePayload({
        units: [makeUnit()],
        cumulative: makeResetCumulative(),
      }),
    );

    const card = mountHealthCard(
      { show_header: true, default_expand_diagnostics: true },
      makeMockHass({ callWS, callService }),
    );

    await vi.waitFor(() => {
      expect(query(card, ".sh-reset-trigger")).not.toBeNull();
    });
    expect(callWS).toHaveBeenCalledTimes(1);

    // Escape dismisses confirm bar and restores focus onto reset trigger.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    const confirmBar = mustQuery(card, ".mv-confirm-bar");
    expect(confirmBar.getAttribute("role")).toBe("region");
    confirmBar.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(query(card, ".mv-confirm-bar")).toBeNull();
    expect(card.shadowRoot?.activeElement?.classList.contains("sh-reset-trigger")).toBe(true);

    // Pending reset disables buttons, ignores double-click & Escape, then triggers fallback WS refresh.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    const submitBtn = mustQuery<HTMLButtonElement>(card, ".sh-confirm-submit");
    submitBtn.click();
    await card.updateComplete;
    expect(submitBtn.disabled).toBe(true);
    submitBtn.click();
    expect(callService).toHaveBeenCalledTimes(1);
    mustQuery(card, ".mv-confirm-bar").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await card.updateComplete;
    expect(query(card, ".mv-confirm-bar")).not.toBeNull();

    pendingReset.resolve();
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledTimes(2);
      expect(query(card, ".mv-confirm-bar")).toBeNull();
    });

    // Closing cumulative disclosure clears an open confirm bar and honors user toggle.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    expect(query(card, ".mv-confirm-bar")).not.toBeNull();
    mustQuery<HTMLButtonElement>(card, ".sh-cumulative-toggle").click();
    await card.updateComplete;
    expect(query(card, ".mv-disclosure-body")).toBeNull();
  });

  it("guards reset lifecycle when reset entity disappears, on empty rejection in German, and on disconnect mid-flight", async () => {
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const pendingReset = createDeferred<void>();
    let resetAttempt = 0;
    const callService = mockCallService(() => {
      resetAttempt += 1;
      if (resetAttempt === 1) {
        return Promise.reject({});
      }
      return pendingReset.promise;
    });

    const withResetPayload = makePayload({
      language: "de",
      cumulative: makeResetCumulative({
        modbus_attempts_total: 10,
        modbus_failures_total: 0,
        link_recycles_total: 0,
        failed_read_groups_total: 0,
        write_issues_total: 0,
      }),
    });
    const { hass, push } = makeSubHass(withResetPayload, { callService });
    const card = mountHealthCard(
      { show_header: true, default_expand_diagnostics: true, language: "de" },
      hass,
    );

    await vi.waitFor(() => {
      expect(query(card, ".sh-reset-trigger")).not.toBeNull();
    });

    // Pushing payload without reset_button_entity_id clears an open confirm bar.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    expect(query(card, ".mv-confirm-bar")).not.toBeNull();
    push({
      ...withResetPayload,
      cumulative: { ...withResetPayload.cumulative, reset_button_entity_id: null },
    });
    await card.updateComplete;
    expect(query(card, ".mv-confirm-bar")).toBeNull();

    // Restoring reset button; rejecting with empty object emits German fallback toast + inline error box.
    push(withResetPayload);
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-confirm-submit").click();
    await vi.waitFor(() => {
      expect(toasts.events.map((e) => e.message)).toContain("Unbekannter Fehler");
      expect(mustQuery(card, ".sh-reset-error .mv-error-box").textContent).toContain(
        "Unbekannter Fehler",
      );
    });
    const deDismissBtn = mustQuery(card, ".sh-reset-error .mv-retry-btn");
    expect(deDismissBtn.getAttribute("aria-label")).toBe("Schließen");
    expect(deDismissBtn.querySelector('ha-icon[icon="mdi:close"]')).not.toBeNull();

    // Disconnecting mid-flight suppresses late rejection toast cleanly.
    toasts.clear();
    mustQuery<HTMLButtonElement>(card, ".sh-confirm-submit").click();
    await card.updateComplete;
    card.remove();
    pendingReset.reject(new Error("late failure"));
    await settle(card);
    expect(toasts.events).toEqual([]);
  });

  it("hides reset control when no cumulative counter sensors are enabled and clears inline error on entity removal or collapse", async () => {
    const callService = mockCallService(async () => {
      throw new Error("Reset timeout");
    });
    const noCountersPayload = makePayload({
      cumulative: makeResetCumulative({ modbus_attempts_total: null }),
    });
    const { hass, push } = makeSubHass(noCountersPayload, { callService });
    const card = mountHealthCard({ show_header: true, default_expand_diagnostics: true }, hass);

    await vi.waitFor(() => {
      expect(query(card, ".mv-disclosure-body")).not.toBeNull();
    });
    expect(mustQuery(card, ".mv-disclosure-body .sh-hint").textContent).toContain(
      "No cumulative counter sensors",
    );
    expect(query(card, ".sh-reset-trigger")).toBeNull();

    // Enabling a counter sensor reveals the reset control; failed reset shows inline error which clears when counters disappear.
    const withCounterPayload = makePayload({
      cumulative: makeResetCumulative({ modbus_attempts_total: 42 }),
    });
    push(withCounterPayload);
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-confirm-submit").click();
    await vi.waitFor(() => {
      expect(mustQuery(card, ".sh-reset-error .mv-error-box").textContent).toContain(
        "Reset timeout",
      );
    });

    // Collapsing disclosure clears inline reset error cleanly.
    mustQuery<HTMLButtonElement>(card, ".sh-cumulative-toggle").click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-cumulative-toggle").click();
    await card.updateComplete;
    expect(mustQuery(card, ".sh-reset-error").classList.contains("is-empty")).toBe(true);

    // Trigger inline error again, then push payload with no counters -> clears both confirm bar and inline error.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-confirm-submit").click();
    await vi.waitFor(() => {
      expect(query(card, ".sh-reset-error .mv-error-box")).not.toBeNull();
    });
    push(noCountersPayload);
    await card.updateComplete;
    expect(query(card, "#sh-reset-confirm-bar")).toBeNull();
    expect(mustQuery(card, ".sh-reset-error").classList.contains("is-empty")).toBe(true);
  });

  it("dismisses reset confirm bar on document-level Escape even when focus moved outside, ignoring while resetting", async () => {
    const pendingReset = createDeferred<void>();
    const callService = mockCallService(() => pendingReset.promise);
    const payload = makePayload({ cumulative: makeResetCumulative() });
    const { hass } = makeSubHass(payload, { callService });
    const card = mountHealthCard({ show_header: true, default_expand_diagnostics: true }, hass);

    await vi.waitFor(() => {
      expect(query(card, ".sh-reset-trigger")).not.toBeNull();
    });

    // Open confirm bar, move focus outside shadow DOM, press Escape on document -> dismisses cleanly.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    expect(query(card, ".mv-confirm-bar")).not.toBeNull();
    const outsideBtn = document.createElement("button");
    document.body.appendChild(outsideBtn);
    outsideBtn.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(query(card, ".mv-confirm-bar")).toBeNull();

    // While reset is in flight, document-level Escape must be ignored.
    mustQuery<HTMLButtonElement>(card, ".sh-reset-trigger").click();
    await card.updateComplete;
    mustQuery<HTMLButtonElement>(card, ".sh-confirm-submit").click();
    await card.updateComplete;
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(query(card, ".mv-confirm-bar")).not.toBeNull();

    pendingReset.resolve();
    await vi.waitFor(() => {
      expect(query(card, ".mv-confirm-bar")).toBeNull();
    });
  });
});
