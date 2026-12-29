import { describe, expect, it } from "vitest";

import {
  formatMatrixDewPointTooltip,
  matrixHumidityTone,
} from "../src/cards/climate_matrix/climate-matrix-logic.ts";
import { CLIMATE_MATRIX_CARD_I18N } from "../src/generated/i18n/climate_matrix.ts";

describe("climate-matrix-logic dew point & mold risk helpers", () => {
  it("escalates humidity tone calmly for elevated and high mold risk while guarding non-finite RH", () => {
    expect(matrixHumidityTone(null, "high")).toBe("neutral");
    expect(matrixHumidityTone(undefined, "elevated")).toBe("neutral");
    expect(matrixHumidityTone(Number.NaN, "high")).toBe("neutral");

    // Resting/low mold risk preserves standard RH thresholds.
    expect(matrixHumidityTone(50, null)).toBe("neutral");
    expect(matrixHumidityTone(50, "low")).toBe("neutral");
    expect(matrixHumidityTone(28, "low")).toBe("warn");
    expect(matrixHumidityTone(67, "low")).toBe("warn");

    // Elevated mold risk elevates normal RH to warn without over-escalating.
    expect(matrixHumidityTone(58, "elevated")).toBe("warn");
    expect(matrixHumidityTone(67, "elevated")).toBe("warn");

    // High mold risk escalates RH tone to error.
    expect(matrixHumidityTone(62, "high")).toBe("error");
    expect(matrixHumidityTone(74, "high")).toBe("error");
    expect(matrixHumidityTone(25, "high")).toBe("error");
  });

  it("formats compact dew-point tooltips across locales, units, and non-finite inputs", () => {
    const enTpl = CLIMATE_MATRIX_CARD_I18N.en.dew_point_short;
    const deTpl = CLIMATE_MATRIX_CARD_I18N.de.dew_point_short;

    expect(formatMatrixDewPointTooltip(null, enTpl, "en")).toBeNull();
    expect(formatMatrixDewPointTooltip(undefined, enTpl, "en")).toBeNull();
    expect(formatMatrixDewPointTooltip(Number.NaN, enTpl, "en")).toBeNull();
    expect(formatMatrixDewPointTooltip(Number.POSITIVE_INFINITY, enTpl, "en")).toBeNull();

    expect(formatMatrixDewPointTooltip(11.2, enTpl, "en", "°C")).toBe("Dew pt. 11.2\u00a0°C");
    expect(formatMatrixDewPointTooltip(11.2, enTpl, "en", "°F")).toBe("Dew pt. 52.2\u00a0°F");
    expect(formatMatrixDewPointTooltip(11.2, enTpl, "en", "K")).toBe("Dew pt. 284.3\u00a0K");
    expect(formatMatrixDewPointTooltip(11.2, deTpl, "de", "°C")).toBe("Taupunkt 11,2\u00a0°C");
    expect(formatMatrixDewPointTooltip(11.2, deTpl, "de", "°F")).toBe("Taupunkt 52,2\u00a0°F");

    const enCompact = CLIMATE_MATRIX_CARD_I18N.en.dew_point_compact;
    const deCompact = CLIMATE_MATRIX_CARD_I18N.de.dew_point_compact;
    expect(formatMatrixDewPointTooltip(11.5, enCompact, "en", "°C")).toBe("DP 11.5\u00a0°C");
    expect(formatMatrixDewPointTooltip(11.5, deCompact, "de", "°C")).toBe("TP 11,5\u00a0°C");
  });
});
