import { afterEach, describe, expect, it, vi } from "vitest";

import {
  BIDI_FSI,
  BIDI_LRI,
  BIDI_PDI,
  convertAirflow,
  convertPower,
  formatAirflow,
  formatPercent,
  formatPower,
  formatSignedDecimal,
  formatSignedTemperatureDelta,
  formatTemperature,
  isolateBidi,
  isRtlDocument,
  isRtlLang,
  resolveAirflowUnit,
  resolveDisplayUnits,
  resolvePowerUnit,
  stripBidiIsolates,
} from "../src/shared/format.ts";
import { makeMockHass } from "./helpers/hass.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("dir");
  document.body.removeAttribute("dir");
});

describe("BiDi isolation helpers", () => {
  it("wraps strings with LRI/PDI or FSI/PDI idempotently and skips placeholders", () => {
    expect(isolateBidi("21,8\u00a0°C")).toBe(`${BIDI_LRI}21,8\u00a0°C${BIDI_PDI}`);
    expect(isolateBidi("+25\u00a0m³/h", "ltr")).toBe(`${BIDI_LRI}+25\u00a0m³/h${BIDI_PDI}`);
    expect(isolateBidi("21,8\u00a0°C", "auto")).toBe(`${BIDI_FSI}21,8\u00a0°C${BIDI_PDI}`);

    // Idempotent: never double-wraps already isolated strings.
    const once = isolateBidi("21,8\u00a0°C");
    expect(isolateBidi(once)).toBe(once);
    const fsiOnce = isolateBidi("21,8\u00a0°C", "auto");
    expect(isolateBidi(fsiOnce)).toBe(fsiOnce);

    // Empty and missing-value placeholders stay bare.
    expect(isolateBidi("")).toBe("");
    expect(isolateBidi("—")).toBe("—");

    expect(stripBidiIsolates(`${BIDI_LRI}+25\u00a0m³/h${BIDI_PDI}`)).toBe("+25\u00a0m³/h");
    expect(stripBidiIsolates(`${BIDI_FSI}21,8\u00a0°C${BIDI_PDI}`)).toBe("21,8\u00a0°C");
  });

  it("detects RTL language tags and RTL document direction safely including SSR", () => {
    expect(isRtlLang("ar")).toBe(true);
    expect(isRtlLang("ar-EG")).toBe(true);
    expect(isRtlLang("he_IL")).toBe(true);
    expect(isRtlLang("fa")).toBe(true);
    expect(isRtlLang("ur-PK")).toBe(true);
    expect(isRtlLang("de-DE")).toBe(false);
    expect(isRtlLang("en")).toBe(false);
    expect(isRtlLang(null)).toBe(false);
    expect(isRtlLang(undefined)).toBe(false);

    expect(isRtlDocument()).toBe(false);
    document.documentElement.dir = "rtl";
    expect(isRtlDocument()).toBe(true);
    document.documentElement.dir = "ltr";
    document.body.dir = "rtl";
    expect(isRtlDocument()).toBe(false);
    document.documentElement.removeAttribute("dir");
    expect(isRtlDocument()).toBe(true);

    vi.stubGlobal("document", undefined);
    expect(isRtlDocument()).toBe(false);
  });

  it("isolates formatted temperature, airflow, power, percent, and signed values under RTL", () => {
    // LTR context keeps plain strings for compatibility.
    expect(formatTemperature(21.8, 1, "de")).toBe("21,8\u00a0°C");
    expect(formatAirflow(25, true)).toBe("+25\u00a0m³/h");
    expect(formatPower(225, 0, "de", "W")).toBe("225\u00a0W");
    expect(formatSignedDecimal(-2.4, 1, "de")).toBe("−2,4");

    // RTL language tag triggers automatic LTR isolation.
    expect(formatTemperature(21.8, 1, "he-IL")).toBe(`${BIDI_LRI}21.8\u00a0°C${BIDI_PDI}`);
    expect(formatSignedTemperatureDelta(15.1, 1, "ar")).toBe(`${BIDI_LRI}+15.1\u00a0°C${BIDI_PDI}`);
    expect(formatAirflow(25, true, "ar")).toBe(`${BIDI_LRI}+25\u00a0m³/h${BIDI_PDI}`);
    expect(formatPower(225, 0, "he")).toBe(`${BIDI_LRI}225\u00a0W${BIDI_PDI}`);
    expect(formatPercent(87, 0, "ar")).toBe(`${BIDI_LRI}87%${BIDI_PDI}`);
    expect(formatSignedDecimal(-2.4, 1, "he")).toBe(`${BIDI_LRI}−2.4${BIDI_PDI}`);

    // Document `dir="rtl"` isolates even when UI language is DE/EN.
    document.documentElement.dir = "rtl";
    expect(formatTemperature(21.8, 1, "de")).toBe(`${BIDI_LRI}21,8\u00a0°C${BIDI_PDI}`);
    expect(formatSignedTemperatureDelta(15.1, 1, "de")).toBe(`${BIDI_LRI}+15,1\u00a0°C${BIDI_PDI}`);
    expect(formatAirflow(25, true, "de")).toBe(`${BIDI_LRI}+25\u00a0m³/h${BIDI_PDI}`);
    expect(formatAirflow(-15, true)).toBe(`${BIDI_LRI}−15\u00a0m³/h${BIDI_PDI}`);
    expect(formatPower(1250, 2, "de", "kW")).toBe(`${BIDI_LRI}1,25\u00a0kW${BIDI_PDI}`);
    expect(formatPercent(87, 0, "de")).toBe(`${BIDI_LRI}87\u00a0%${BIDI_PDI}`);
    expect(formatSignedDecimal(3.5, 1, "de")).toBe(`${BIDI_LRI}+3,5${BIDI_PDI}`);
  });
});

describe("DisplayUnits resolution, conversion, and formatting", () => {
  it("resolves temperature, airflow, and power units from entity attributes and HA unit_system", () => {
    expect(resolveDisplayUnits(undefined)).toEqual({
      temperature: "°C",
      airflow: "m³/h",
      power: "W",
    });

    const imperialHass = makeMockHass({
      config: { unit_system: { temperature: "°F", volume: "ft³" } },
      states: {
        "sensor.room_temp": { state: "70", attributes: { unit_of_measurement: "°F" } },
        "sensor.supply_flow": { state: "35", attributes: { unit_of_measurement: "ft³/min" } },
        "sensor.hrv_power": { state: "1.2", attributes: { unit_of_measurement: "kW" } },
        "sensor.alt_flow": { state: "12", attributes: { unit_of_measurement: "L/s" } },
      },
    });

    expect(resolveDisplayUnits(imperialHass)).toEqual({
      temperature: "°F",
      airflow: "CFM",
      power: "W",
    });

    expect(
      resolveDisplayUnits(imperialHass, {
        temperature: "sensor.room_temp",
        airflow: "sensor.supply_flow",
        power: "sensor.hrv_power",
      }),
    ).toEqual({
      temperature: "°F",
      airflow: "CFM",
      power: "kW",
    });

    expect(resolveAirflowUnit(imperialHass, "sensor.alt_flow")).toBe("L/s");
    expect(resolvePowerUnit(imperialHass, "sensor.hrv_power")).toBe("kW");
    expect(resolvePowerUnit(imperialHass, "sensor.missing")).toBe("W");
  });

  it("converts and formats airflow (m³/h, CFM, L/s) and power (W, kW) with locale grouping", () => {
    expect(convertAirflow(100, "m³/h")).toBe(100);
    expect(convertAirflow(100, "CFM")).toBeCloseTo(58.8578, 3);
    expect(convertAirflow(100, "ft³/min")).toBeCloseTo(58.8578, 3);
    expect(convertAirflow(36, "L/s")).toBeCloseTo(10, 5);
    expect(Number.isNaN(convertAirflow(Number.NaN, "CFM"))).toBe(true);

    expect(formatAirflow(1200, false, "de")).toBe("1.200\u00a0m³/h");
    expect(formatAirflow(1200, true, "en")).toBe("+1,200\u00a0m³/h");
    expect(formatAirflow(100, false, "en", "CFM")).toBe("59\u00a0CFM");
    expect(formatAirflow(100, true, "en", "ft³/min")).toBe("+59\u00a0CFM");
    expect(formatAirflow(36, false, "de", "L/s")).toBe("10,0\u00a0L/s");
    expect(formatAirflow(-18, true, "en", "L/s")).toBe("−5.0\u00a0L/s");
    expect(formatAirflow(Number.NaN, false, "en", "CFM")).toBe("—");
    expect(formatAirflow(Number.POSITIVE_INFINITY, false, "en", "CFM")).toBe("—");
    expect(formatAirflow(null, false, "en", "L/s")).toBe("—");

    expect(convertPower(225, "W")).toBe(225);
    expect(convertPower(1250, "kW")).toBeCloseTo(1.25, 5);
    expect(Number.isNaN(convertPower(Number.NaN, "kW"))).toBe(true);

    expect(formatPower(225, 0, "en", "W")).toBe("225\u00a0W");
    expect(formatPower(1250, 2, "de", "kW")).toBe("1,25\u00a0kW");
    expect(formatPower(1250, 2, "en", "kW")).toBe("1.25\u00a0kW");
    expect(formatPower(null, 1, "en", "W")).toBe("—");
    expect(formatPower(Number.POSITIVE_INFINITY, 1, "en", "kW")).toBe("—");
  });
});
