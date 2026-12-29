import { describe, expect, it } from "vitest";

import { isTerminalWriteIssue } from "../src/cards/shared.ts";
import {
  buildControlCurveGeometry,
  buildOrderedSettingWrites,
  computeDirtyKeys,
  effectiveSettingValue,
  isCurveModeActive,
  isSettingFieldWritable,
  normalizeSettingInput,
  percentToApproxAirflow,
  stepSettingValue,
  validateSettingDrafts,
} from "../src/cards/unit_settings/unit-settings-logic.ts";
import { makeSettingField, makeUnitSettingsPayload as sampleSettings } from "./helpers/fixtures.ts";

describe("unit settings pure logic", () => {
  it("computes effective values, stepping, normalization, and airflow conversions including -0 and non-finite guards", () => {
    const payload = sampleSettings();
    const startField = payload.humidity_settings[0];
    const minField = payload.humidity_settings[1];
    const maxField = payload.humidity_settings[2];

    expect(effectiveSettingValue(minField, {})).toBe(20);
    expect(effectiveSettingValue(minField, { humidity_min_level: 30 })).toBe(30);
    expect(effectiveSettingValue(minField, {}, { humidity_min_level: 40 })).toBe(40);
    expect(effectiveSettingValue(minField, {}, { humidity_min_level: Number.NaN })).toBe(20);
    expect(effectiveSettingValue(minField, { humidity_min_level: Number.NaN })).toBeNull();
    expect(effectiveSettingValue({ ...maxField, enabled: false }, { humidity_max_level: 80 })).toBe(
      50,
    );
    expect(
      effectiveSettingValue({ ...maxField, entity_id: "   " }, { humidity_max_level: 80 }),
    ).toBe(50);

    // Prototype keys must not collide with Object.prototype methods.
    const protoField = makeSettingField({
      key: "toString",
      entity_id: "number.proto",
      enabled: true,
      value: 15,
    });
    expect(effectiveSettingValue(protoField, {})).toBe(15);

    // Stepping clamps cleanly, aligns off-step values, and guards invalid step metadata.
    expect(stepSettingValue(minField, 20, 1)).toBe(30);
    expect(stepSettingValue(minField, 0, -1)).toBe(0);
    expect(stepSettingValue(minField, null, 1)).toBe(10);
    expect(stepSettingValue(minField, 26, 1)).toBe(30);
    expect(stepSettingValue(minField, 26, -1)).toBe(20);
    expect(stepSettingValue(minField, 24, -1)).toBe(20);
    expect(stepSettingValue(minField, Number.NaN, 1)).toBe(10);
    expect(Object.is(stepSettingValue(minField, -0, -1), 0)).toBe(true);
    expect(stepSettingValue({ ...startField, step: -5 }, 60, 1)).toBe(61);

    // Normalization snaps to step grid, preserves non-finite sentinels, and normalizes -0 to +0.
    expect(normalizeSettingInput(minField, 34)).toBe(30);
    expect(normalizeSettingInput(minField, 24.6)).toBe(20);
    expect(normalizeSettingInput(startField, 55.6)).toBe(56);
    expect(Object.is(normalizeSettingInput(startField, -0), 0)).toBe(true);
    expect(Object.is(normalizeSettingInput(minField, -0.2), 0)).toBe(true);
    expect(normalizeSettingInput(minField, Number.NaN)).toBeNaN();
    expect(normalizeSettingInput(minField, Number.POSITIVE_INFINITY)).toBe(
      Number.POSITIVE_INFINITY,
    );
    expect(normalizeSettingInput({ ...minField, step: 0 }, 24.6)).toBe(25);
    expect(normalizeSettingInput({ ...minField, step: Number.NaN }, 24.6)).toBe(25);

    // Approximate airflow rounds cleanly, clamps >100%, rejects non-finite/non-positive inputs, and normalizes -0.
    expect(percentToApproxAirflow(50, 97)).toBe(49);
    expect(percentToApproxAirflow(150, 97)).toBe(97);
    expect(Object.is(percentToApproxAirflow(-0, 100), 0)).toBe(true);
    expect(percentToApproxAirflow(null, 100)).toBeNull();
    expect(percentToApproxAirflow(Number.NaN, 100)).toBeNull();
    expect(percentToApproxAirflow(50, 0)).toBeNull();
    expect(percentToApproxAirflow(50, Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("detects dirty keys, validates ranges and min <= max, and checks mode/writability/terminal issues", () => {
    const payload = sampleSettings();
    const startField = payload.humidity_settings[0];
    const maxField = payload.humidity_settings[2];

    // Dirty key detection ignores unchanged values and disabled fields.
    expect(
      computeDirtyKeys(payload, {
        humidity_min_level: 20,
        humidity_max_level: 80,
        external_input_level: 40,
      }),
    ).toEqual(["humidity_max_level"]);

    // Validation catches min > max and out-of-range edits.
    const issues = validateSettingDrafts(payload, {
      humidity_min_level: 70, // > live max 50
      humidity_starting_point: 95, // > 80
    });
    expect(issues.some((i) => i.kind === "min_exceeds_max" && i.curve === "humidity")).toBe(true);
    expect(
      issues.some((i) => i.kind === "out_of_range" && i.fieldKey === "humidity_starting_point"),
    ).toBe(true);

    // Disabled/stale partner draft cannot bypass min <= max validation.
    const disabledMaxPayload = sampleSettings();
    disabledMaxPayload.humidity_settings[2] = {
      ...disabledMaxPayload.humidity_settings[2],
      enabled: false,
      entity_id: null,
      value: 50,
    };
    expect(
      validateSettingDrafts(disabledMaxPayload, {
        humidity_min_level: 60,
        humidity_max_level: 80,
      }),
    ).toEqual([{ kind: "min_exceeds_max", curve: "humidity", min: 60, max: 50, unit: "%" }]);

    // Terminal write issue classifier.
    expect(isTerminalWriteIssue("mismatch")).toBe(true);
    expect(isTerminalWriteIssue("unconfirmed")).toBe(true);
    expect(isTerminalWriteIssue("failed")).toBe(true);
    expect(isTerminalWriteIssue("confirmed")).toBe(false);
    expect(isTerminalWriteIssue(null)).toBe(false);

    // Curve mode activity checks (including whitespace trimming).
    expect(isCurveModeActive("humidity", "automatic")).toBe(true);
    expect(isCurveModeActive("humidity", " automatic ")).toBe(true);
    expect(isCurveModeActive("co2", "automatic")).toBe(true);
    expect(isCurveModeActive("humidity", "humidity_control")).toBe(true);
    expect(isCurveModeActive("co2", "humidity_control")).toBe(false);
    expect(isCurveModeActive("co2", "co2_control")).toBe(true);
    expect(isCurveModeActive("humidity", "co2_control")).toBe(false);
    expect(isCurveModeActive("humidity", "manual")).toBe(false);
    expect(isCurveModeActive("co2", null)).toBe(false);

    // Offline, unavailable control group, or unknown/missing min/max partner blocks writes safely.
    const offlinePayload = sampleSettings({ available: false });
    expect(isSettingFieldWritable(offlinePayload, offlinePayload.humidity_settings[0])).toBe(false);

    const staleCtrl = sampleSettings({
      control_settings_available: false,
      external_input_enabled: true,
      external_input_settings: [
        {
          ...payload.external_input_settings[0],
          entity_id: "number.living_ext_level",
          enabled: true,
          value: 50,
        },
        ...payload.external_input_settings.slice(1),
      ],
    });
    expect(isSettingFieldWritable(staleCtrl, staleCtrl.humidity_settings[0])).toBe(false);
    expect(isSettingFieldWritable(staleCtrl, staleCtrl.external_input_settings[0])).toBe(true);

    const nullMaxPartner = sampleSettings();
    nullMaxPartner.humidity_settings[2] = { ...nullMaxPartner.humidity_settings[2], value: null };
    expect(
      isSettingFieldWritable(nullMaxPartner, nullMaxPartner.humidity_settings[1], {
        humidity_min_level: 70,
      }),
    ).toBe(false);

    const nullMinPayload = sampleSettings();
    nullMinPayload.humidity_settings[1] = { ...nullMinPayload.humidity_settings[1], value: null };
    expect(isSettingFieldWritable(nullMinPayload, nullMinPayload.humidity_settings[2])).toBe(false);
    expect(
      isSettingFieldWritable(nullMinPayload, nullMinPayload.humidity_settings[2], {
        humidity_min_level: 20,
      }),
    ).toBe(true);

    const missingPartnerPayload = sampleSettings({
      humidity_settings: [startField, maxField],
    });
    expect(isSettingFieldWritable(missingPartnerPayload, maxField)).toBe(false);

    // Non-admin redacted payload (enabled: true, entity_id: null) stays read-only and non-writable.
    const nonAdminBase = sampleSettings({
      device_url: null,
      external_input_enabled: true,
    });
    const nonAdminPayload = {
      ...nonAdminBase,
      humidity_settings: nonAdminBase.humidity_settings.map((f) => ({
        ...f,
        enabled: true,
        entity_id: null,
      })),
      co2_settings: nonAdminBase.co2_settings.map((f) => ({
        ...f,
        enabled: true,
        entity_id: null,
      })),
      external_input_settings: [
        makeSettingField({
          key: "external_input_level",
          entity_id: null,
          enabled: true,
          value: 40,
          min_value: 10,
        }),
      ],
    };
    const nonAdminDrafts = {
      humidity_starting_point: 65,
      co2_min_level: 40,
      external_input_level: 50,
    };
    for (const field of [
      ...nonAdminPayload.humidity_settings,
      ...nonAdminPayload.co2_settings,
      ...nonAdminPayload.external_input_settings,
    ]) {
      expect(isSettingFieldWritable(nonAdminPayload, field, nonAdminDrafts)).toBe(false);
    }
    expect(effectiveSettingValue(nonAdminPayload.humidity_settings[0], nonAdminDrafts)).toBe(60);
    expect(effectiveSettingValue(nonAdminPayload.external_input_settings[0], nonAdminDrafts)).toBe(
      40,
    );
    expect(computeDirtyKeys(nonAdminPayload, nonAdminDrafts)).toEqual([]);
    expect(buildOrderedSettingWrites(nonAdminPayload, nonAdminDrafts)).toEqual([]);
  });

  it("orders sequential min/max writes safely across raise, lower, expand, unknown-partner, and corrupted states", () => {
    const payload = sampleSettings();

    // Raising both min and max above live max (50 -> 60..80) MUST write max BEFORE min.
    const raiseWrites = buildOrderedSettingWrites(payload, {
      humidity_min_level: 60,
      humidity_max_level: 80,
      humidity_starting_point: 55,
    });
    expect(raiseWrites.map((w) => w.key)).toEqual([
      "humidity_max_level",
      "humidity_min_level",
      "humidity_starting_point",
    ]);

    // Lowering both min and max below live min (30..80 -> 10..20) MUST write min BEFORE max.
    const lowerWrites = buildOrderedSettingWrites(payload, {
      co2_min_level: 10,
      co2_max_level: 20,
    });
    expect(lowerWrites.map((w) => w.key)).toEqual(["co2_min_level", "co2_max_level"]);
    expect(buildOrderedSettingWrites(payload, {})).toEqual([]);

    // Offline, null partner, or invalid drafts refuse writes cleanly.
    expect(
      buildOrderedSettingWrites(sampleSettings({ available: false }), {
        humidity_starting_point: 55,
      }),
    ).toEqual([]);
    const nullPartner = sampleSettings();
    nullPartner.humidity_settings[2] = { ...nullPartner.humidity_settings[2], value: null };
    expect(buildOrderedSettingWrites(nullPartner, { humidity_min_level: 70 })).toEqual([]);
    expect(buildOrderedSettingWrites(payload, { humidity_starting_point: 95 })).toEqual([]);
    expect(buildOrderedSettingWrites(payload, { humidity_starting_point: Number.NaN })).toEqual([]);
    expect(buildOrderedSettingWrites(payload, { humidity_min_level: 70 })).toEqual([]);

    // Normalized -0 writes emit +0.
    const zeroWrite = buildOrderedSettingWrites(payload, { humidity_min_level: -0 });
    expect(zeroWrite).toHaveLength(1);
    expect(Object.is(zeroWrite[0]?.value, 0)).toBe(true);

    // Unknown live max with both drafted writes min BEFORE max so liveMin cannot reject max.
    const unknownMax = sampleSettings();
    unknownMax.humidity_settings[1] = { ...unknownMax.humidity_settings[1], value: 50 };
    unknownMax.humidity_settings[2] = { ...unknownMax.humidity_settings[2], value: null };
    expect(
      buildOrderedSettingWrites(unknownMax, {
        humidity_min_level: 20,
        humidity_max_level: 30,
      }).map((w) => w.key),
    ).toEqual(["humidity_min_level", "humidity_max_level"]);

    // Unknown live min with max rising writes max BEFORE min.
    const unknownMin = sampleSettings();
    unknownMin.humidity_settings[1] = { ...unknownMin.humidity_settings[1], value: null };
    unknownMin.humidity_settings[2] = { ...unknownMin.humidity_settings[2], value: 50 };
    expect(
      buildOrderedSettingWrites(unknownMin, {
        humidity_min_level: 40,
        humidity_max_level: 80,
      }).map((w) => w.key),
    ).toEqual(["humidity_max_level", "humidity_min_level"]);

    // Expanding both min and max writes max BEFORE min.
    expect(
      buildOrderedSettingWrites(payload, {
        humidity_min_level: 10,
        humidity_max_level: 80,
      }).map((w) => w.key),
    ).toEqual(["humidity_max_level", "humidity_min_level"]);

    // Recovering from a corrupted device state (liveMin > liveMax) writes min BEFORE max when nextMax < liveMin.
    const corruptedPair = sampleSettings();
    corruptedPair.humidity_settings[1] = { ...corruptedPair.humidity_settings[1], value: 60 };
    corruptedPair.humidity_settings[2] = { ...corruptedPair.humidity_settings[2], value: 40 };
    expect(
      buildOrderedSettingWrites(corruptedPair, {
        humidity_min_level: 30,
        humidity_max_level: 50,
      }).map((w) => w.key),
    ).toEqual(["humidity_min_level", "humidity_max_level"]);
  });

  it("computes SVG curve geometry for humidity and CO2 with live markers and boundary/NaN guards", () => {
    const humActive = buildControlCurveGeometry("humidity", 60, 20, 80, 68);
    expect(humActive.linePath).toContain("M");
    expect(humActive.areaPath).toContain("Z");
    expect(humActive.liveActive).toBe(true);
    expect(humActive.liveX).not.toBeNull();

    const co2Idle = buildControlCurveGeometry("co2", 800, 20, 80, 600);
    expect(co2Idle.liveActive).toBe(false);

    const co2Max = buildControlCurveGeometry("co2", 800, 20, 80, 1400);
    expect(co2Max.liveActive).toBe(true);

    const noLive = buildControlCurveGeometry("humidity", null, null, null, null);
    expect(noLive.liveX).toBeNull();

    // Out-of-range starting point clamps x2 inside plot width and keeps liveActive false below start.
    const clampedGeom = buildControlCurveGeometry("humidity", 100, 20, 80, 95);
    expect(clampedGeom.xRampEnd).toBeLessThanOrEqual(clampedGeom.width - clampedGeom.padRight);
    expect(clampedGeom.rampEndVal).toBeGreaterThanOrEqual(100);
    expect(clampedGeom.liveActive).toBe(false);
    expect(clampedGeom.liveY).toBe(clampedGeom.yMin);

    // Above-domain live value above an above-domain start activates at yMax without inversion.
    const aboveDomainActive = buildControlCurveGeometry("humidity", 100, 20, 80, 105);
    expect(aboveDomainActive.liveActive).toBe(true);
    expect(aboveDomainActive.liveY).toBe(aboveDomainActive.yMax);

    // Minimum visual ramp width keeps live marker geometrically on the drawn ramp segment.
    const narrowRamp = buildControlCurveGeometry("humidity", 90, 20, 80, 92);
    expect(narrowRamp.rampEndVal).toBeGreaterThan(90);
    expect(narrowRamp.liveActive).toBe(true);
    expect(narrowRamp.liveX).not.toBeNull();
    expect(narrowRamp.liveY).not.toBeNull();
    const expectedT =
      ((narrowRamp.liveX ?? 0) - narrowRamp.xStart) / (narrowRamp.xRampEnd - narrowRamp.xStart);
    const expectedY = narrowRamp.yMin + expectedT * (narrowRamp.yMax - narrowRamp.yMin);
    expect(narrowRamp.liveY).toBeCloseTo(expectedY, 6);

    // Below-domain start clamps live marker cleanly to left edge or along the drawn ramp.
    const belowDomainLeft = buildControlCurveGeometry("humidity", 10, 20, 80, 25);
    expect(belowDomainLeft.liveActive).toBe(true);
    expect(belowDomainLeft.liveX).toBe(belowDomainLeft.padLeft);
    expect(belowDomainLeft.liveY).toBe(belowDomainLeft.yMin);

    const belowDomainMid = buildControlCurveGeometry("humidity", 10, 20, 80, 36);
    expect(belowDomainMid.liveActive).toBe(true);
    expect(belowDomainMid.liveY).toBeLessThan(belowDomainMid.yMin);
    expect(belowDomainMid.liveY).toBeGreaterThan(belowDomainMid.yMax);

    // Non-finite inputs and inverted min > max drafts produce valid, NaN-free SVG geometry.
    const nanGeom = buildControlCurveGeometry(
      "co2",
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NaN,
      Number.NaN,
    );
    expect(nanGeom.linePath).not.toContain("NaN");
    expect(nanGeom.areaPath).not.toContain("NaN");
    expect(nanGeom.liveX).toBeNull();
    expect(nanGeom.liveY).toBeNull();

    const invertedLevels = buildControlCurveGeometry("humidity", 60, 70, 50, 68);
    expect(invertedLevels.loPct).toBe(70);
    expect(invertedLevels.hiPct).toBe(70);
    expect(invertedLevels.yMin).toBe(invertedLevels.yMax);
  });
});
