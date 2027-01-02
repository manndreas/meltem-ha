import type { ReactiveController, ReactiveControllerHost } from "lit";
import { describe, expect, it, vi } from "vitest";

import {
  BulkCopyController,
  type BulkCopyTarget,
  EMPTY_STEP_INSPECTION,
  formatBulkCopyError,
  formatBulkCopyWarningDetails,
  inspectCopyDeviceSettingsResponse,
  inspectCopyScheduleResponse,
  mergeStepInspections,
  PartialTargetCopyError,
  resolveBulkCopyToast,
} from "../src/controllers/bulk_copy.ts";
import { createDeferred } from "./helpers/hass.ts";

function createHost() {
  const controllers: ReactiveController[] = [];
  const requestUpdate = vi.fn();
  const host: ReactiveControllerHost & { disconnect: () => void } = {
    addController(c) {
      controllers.push(c);
    },
    removeController(c) {
      const idx = controllers.indexOf(c);
      if (idx >= 0) controllers.splice(idx, 1);
    },
    requestUpdate,
    updateComplete: Promise.resolve(true),
    disconnect() {
      for (const c of controllers) c.hostDisconnected?.();
    },
  };
  return { host, requestUpdate };
}

describe("BulkCopyController and response inspection helpers", () => {
  const TARGETS: readonly BulkCopyTarget[] = [
    { key: "slave_3", name: "Bedroom" },
    { key: "slave_4", name: "Office" },
    { key: "slave_5", name: "Bath" },
  ];

  it("inspects device-settings and schedule copy payloads accurately without masking partial/aborted outcomes", () => {
    expect(inspectCopyDeviceSettingsResponse(null)).toEqual(EMPTY_STEP_INSPECTION);
    expect(
      inspectCopyDeviceSettingsResponse({
        results: [
          {
            copied: ["humidity_min_level", "humidity_max_level"],
            clamped: ["keypad_high_airflow"],
            unsupported: ["co2_starting_point"],
            skipped: ["two_sensor_voc_threshold"],
            aborted: false,
          },
        ],
      }),
    ).toEqual({
      aborted: false,
      copiedCount: 2,
      clampedCount: 1,
      unsupportedCount: 1,
      skippedCount: 1,
      warningCount: 0,
      error: null,
    });

    expect(
      inspectCopyDeviceSettingsResponse({
        results: [{ aborted: true, error: "Write timeout" }],
      }),
    ).toMatchObject({ aborted: true, error: "Write timeout" });

    expect(
      inspectCopyScheduleResponse({
        results: [
          {
            copied_count: 6,
            skipped: 1,
            warnings: ["Clamped 2 points"],
          },
        ],
      }),
    ).toEqual({
      aborted: false,
      copiedCount: 6,
      clampedCount: 0,
      unsupportedCount: 0,
      skippedCount: 1,
      warningCount: 1,
      error: null,
    });

    const merged = mergeStepInspections(
      { ...EMPTY_STEP_INSPECTION, copiedCount: 3, clampedCount: 1 },
      { ...EMPTY_STEP_INSPECTION, copiedCount: 2, aborted: true, unsupportedCount: 2 },
    );
    expect(merged).toEqual({
      aborted: true,
      copiedCount: 5,
      clampedCount: 1,
      unsupportedCount: 2,
      skippedCount: 0,
      warningCount: 0,
      error: null,
    });
  });

  it("never resolves a green success toast when targets are clamped, unsupported, skipped, warned, or aborted", async () => {
    const { host } = createHost();
    const ctrl = new BulkCopyController(host);

    const clampedRun = await ctrl.run(TARGETS.slice(0, 2), async (target) =>
      inspectCopyDeviceSettingsResponse({
        results: [
          target.key === "slave_3"
            ? { clamped: ["keypad_high_airflow"] }
            : { copied: ["keypad_high_airflow"] },
        ],
      }),
    );
    expect(clampedRun.outcome).toBe("partial_warnings");
    expect(clampedRun.clampedCount).toBe(1);
    const warnToast = resolveBulkCopyToast(clampedRun, "en", {
      success: (n) => `Copied ${n}`,
      cancelled: (d, t) => `Cancelled ${d}/${t}`,
    });
    expect(warnToast?.kind).toBe("warning");
    expect(warnToast?.message).toContain("1 clamped");

    const abortedRun = await ctrl.run(TARGETS.slice(0, 2), async (target) =>
      inspectCopyDeviceSettingsResponse({
        results: [target.key === "slave_4" ? { aborted: true } : { copied: ["a"] }],
      }),
    );
    expect(abortedRun.outcome).toBe("aborted");
    expect(abortedRun.abortedTargets.map((t) => t.key)).toEqual(["slave_4"]);
    const abortToast = resolveBulkCopyToast(abortedRun, "de", {
      success: (n) => `Kopiert ${n}`,
      cancelled: (d, t) => `Abgebrochen ${d}/${t}`,
    });
    expect(abortToast?.kind).toBe("warning");
    expect(abortToast?.message).toContain("abgebrochen");

    const cleanRun = await ctrl.run(TARGETS.slice(0, 1), async () => EMPTY_STEP_INSPECTION);
    expect(cleanRun.outcome).toBe("success");
    expect(
      resolveBulkCopyToast(cleanRun, "en", {
        success: (n) => `Copied ${n}`,
        cancelled: (d, t) => `Cancelled ${d}/${t}`,
      }),
    ).toEqual({ message: "Copied 1", kind: "success" });

    expect(
      formatBulkCopyWarningDetails(
        {
          total: 2,
          completedCount: 2,
          clampedCount: 1,
          unsupportedCount: 2,
          skippedCount: 3,
          warningCount: 1,
        },
        "en",
      ),
    ).toContain("1 warning");
  });

  it("tracks reactive cancelling state, handles PartialTargetCopyError, and resets cleanly on disconnect", async () => {
    const { host } = createHost();
    const ctrl = new BulkCopyController(host);
    const gate = createDeferred<void>();

    const cancelRunPromise = ctrl.run(TARGETS, async (target) => {
      if (target.key === "slave_3") {
        await gate.promise;
      }
      return EMPTY_STEP_INSPECTION;
    });
    expect(ctrl.running).toBe(true);
    expect(ctrl.cancelling).toBe(false);
    expect(ctrl.currentTarget?.key).toBe("slave_3");
    expect(ctrl.currentStep).toBe(1);

    ctrl.cancel();
    expect(ctrl.cancelling).toBe(true);
    gate.resolve();
    const cancelled = await cancelRunPromise;
    expect(cancelled.outcome).toBe("cancelled");
    expect(cancelled.completedCount).toBe(1);
    expect(ctrl.running).toBe(false);
    expect(ctrl.cancelling).toBe(false);

    // PartialTargetCopyError notes the partially updated room in error summary.
    const partialFail = await ctrl.run(TARGETS.slice(0, 2), async (target) => {
      if (target.key === "slave_4") {
        throw new PartialTargetCopyError(new Error("Schedule write failed"));
      }
      return EMPTY_STEP_INSPECTION;
    });
    expect(partialFail.outcome).toBe("error");
    expect(partialFail.failedTargetPartiallyUpdated).toBe(true);
    const errText = formatBulkCopyError(partialFail, "en");
    expect(errText).toContain("Bedroom, Office");
    expect(errText).toContain("Schedule write failed");

    // Host disconnect aborts an in-flight copy cleanly with outcome "reset".
    const discGate = createDeferred<void>();
    const discPromise = ctrl.run(TARGETS.slice(0, 1), async () => {
      await discGate.promise;
      return EMPTY_STEP_INSPECTION;
    });
    host.disconnect();
    expect(ctrl.running).toBe(false);
    discGate.resolve();
    const resetResult = await discPromise;
    expect(resetResult.outcome).toBe("reset");
    expect(
      resolveBulkCopyToast(resetResult, "en", {
        success: (n) => `${n}`,
        cancelled: (d, t) => `${d}/${t}`,
      }),
    ).toBeNull();
  });
});
