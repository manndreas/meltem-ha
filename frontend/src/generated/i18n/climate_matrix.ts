/**
 * AUTO-GENERATED from `custom_components/meltem_ventilation/locale/*.json`.
 *
 * Do NOT edit by hand — run `python3 tools/sync_translations.py` (or `make i18n-sync`).
 */

export const CLIMATE_MATRIX_CARD_I18N = {
  "en": {
    "title": "Room climate overview",
    "rooms_offline": "{count} offline",
    "col_temp": "Temp",
    "col_humidity": "RH",
    "col_dehum": "Drying",
    "col_dehum_aria": "Dehumidification",
    "mode_frost": "Frost",
    "dehum_not_possible": "Drying not possible",
    "dehum_tooltip_aria": "Dehumidification info for {unit}",
    "open_details": "{unit}: open {metric} details",
    "airflow_aria": "Supply {supply}, extract {extract}",
    "hrv_power_hint": "{power} W",
    "dew_point_short": "Dew pt. {value}",
    "dew_point_compact": "DP {value}",
    "mold_risk_elevated_sr": "Elevated moisture",
    "mold_risk_high_sr": "Mold risk"
  },
  "de": {
    "title": "Raumklima-Übersicht",
    "rooms_offline": "{count} offline",
    "col_temp": "Temp.",
    "col_humidity": "rF",
    "col_dehum": "Trocknen",
    "col_dehum_aria": "Entfeuchtung",
    "mode_frost": "Frost",
    "dehum_not_possible": "Entfeuchtung nicht möglich",
    "dehum_tooltip_aria": "Entfeuchtungs-Info für {unit}",
    "open_details": "{unit}: Details zu {metric} öffnen",
    "airflow_aria": "Zuluft {supply}, Abluft {extract}",
    "hrv_power_hint": "{power} W",
    "dew_point_short": "Taupunkt {value}",
    "dew_point_compact": "TP {value}",
    "mold_risk_elevated_sr": "Erhöhte Feuchte",
    "mold_risk_high_sr": "Schimmelrisiko"
  }
} as const;
export type ClimateMatrixCardI18nKey = keyof typeof CLIMATE_MATRIX_CARD_I18N.en;
