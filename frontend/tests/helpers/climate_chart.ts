import { type nothing, render, type TemplateResult } from "lit";

import type { ClimateHistoryMetaPayload } from "../../src/generated/ws_types.ts";
import { makeClimateCompareUnit, makeHouseClimateHistoryMeta } from "./fixtures.ts";

export function assertNonNull<T>(value: T | null | undefined, label = "value"): T {
  if (value === null || value === undefined) {
    throw new Error(`Expected ${label} to be defined`);
  }
  return value;
}

export function mustQuery<T extends Element = HTMLElement>(
  root: ParentNode | null | undefined,
  selector: string,
): T {
  const node = root?.querySelector<T>(selector) ?? null;
  if (!node) {
    throw new Error(`Expected element matching "${selector}"`);
  }
  return node;
}

export function queryAll<T extends Element = HTMLElement>(
  root: ParentNode | null | undefined,
  selector: string,
): T[] {
  return Array.from(root?.querySelectorAll<T>(selector) ?? []);
}

export function makeRect(left: number, width: number, height = 168): DOMRect {
  return {
    left,
    top: 0,
    right: left + width,
    bottom: height,
    width,
    height,
    x: left,
    y: 0,
    toJSON: () => ({}),
  };
}

export function mountTemplate(tpl: TemplateResult | typeof nothing): HTMLDivElement {
  const host = document.createElement("div");
  render(tpl, host);
  return host;
}

export function makeHouseCompareMeta(): ClimateHistoryMetaPayload {
  return makeHouseClimateHistoryMeta({
    entities: {
      supply_air_flow: "sensor.gw_supply",
      extract_air_flow: "sensor.gw_extract",
      heat_recovery_power: "sensor.gw_hrv_power",
      heat_loss_power: "sensor.gw_loss_power",
    },
    live: {
      supply_air_flow: 110,
      extract_air_flow: 110,
      heat_recovery_power: 420,
      heat_loss_power: 68,
    },
    compare_units: [
      makeClimateCompareUnit({
        key: "slave_2",
        name: "Living room",
        entities: {
          extract_air_temperature: "sensor.living_temp",
          humidity_extract_air: "sensor.living_rh",
          absolute_humidity_extract_air: "sensor.living_abs_hum",
          co2_extract_air: "sensor.living_co2",
          heat_recovery_efficiency: "sensor.living_hrv",
        },
        live: {
          extract_air_temperature: 21.6,
          humidity_extract_air: 55,
          absolute_humidity_extract_air: 10.4,
          co2_extract_air: 840,
          heat_recovery_efficiency: 87.3,
        },
      }),
      makeClimateCompareUnit({
        key: "slave_3",
        name: "Bedroom",
        entities: {
          extract_air_temperature: "sensor.bed_temp",
          humidity_extract_air: "sensor.bed_rh",
          absolute_humidity_extract_air: "sensor.bed_abs_hum",
          heat_recovery_efficiency: "sensor.bed_hrv",
        },
        live: {
          extract_air_temperature: 19.4,
          humidity_extract_air: 51,
          absolute_humidity_extract_air: 8.6,
          heat_recovery_efficiency: 85.0,
        },
      }),
      makeClimateCompareUnit({
        key: "slave_4",
        name: "Office",
        entities: {
          extract_air_temperature: "sensor.office_temp",
          humidity_extract_air: "sensor.office_rh",
          co2_extract_air: "sensor.office_co2",
          voc_supply_air: "sensor.office_voc",
          heat_recovery_efficiency: "sensor.office_hrv",
        },
        live: {
          extract_air_temperature: 22.8,
          humidity_extract_air: 47,
          co2_extract_air: 1120,
          voc_supply_air: 430,
          heat_recovery_efficiency: 88.1,
        },
      }),
    ],
  });
}
