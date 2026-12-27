/**
 * AUTO-GENERATED from `custom_components/meltem_ventilation/locale/*.json`.
 *
 * Do NOT edit by hand — run `python3 tools/sync_translations.py` (or `make i18n-sync`).
 */

export const ROOM_CARD_I18N = {
  "en": {
    "power_on_restore": "Turn ventilation on ({value} m³/h)",
    "power_off": "Turn ventilation off",
    "link_toggle_aria": "Link supply and extract air",
    "intensive_tooltip": "Temporarily overrides the base operating mode with maximum intensive airflow until the unit timer ends.",
    "sensor_auto_short": "Sensor",
    "sensor_manual_hint": "Select the active mode again to return to manual.",
    "sensor_tooltip": "In sensor control mode, the unit regulates airflow automatically based on measured indoor air quality.",
    "source_measured": "Measured (unit-controlled)",
    "manual_override_preview": "→ Manual",
    "measured_actual": "Measured {value}",
    "measured_short": "Meas. {value}",
    "measured_differs_note": "Measured airflow differs from target",
    "measured_divergence_hint": "Target accepted by the unit; measured airflow currently differs (e.g. ramp-up, frost protection, or minimum speed).",
    "balance_apply": "Balance ({value})",
    "balance_apply_aria": "Balance supply and extract to {value} m³/h",
    "kpi_outdoor_temp": "Outdoor",
    "dehumidify_tooltip": "Supply air ({supply} g/m³) is drier than room air ({extract} g/m³) — ventilating lowers indoor moisture.",
    "hrv_fans_stopped": "Heat recovery efficiency is unavailable while the supply or extract fan is stopped.",
    "hrv_missing": "Waiting for temperature and airflow readings.",
    "filter_due": "Filter change due",
    "tile_alerts_aria": "{count} alerts: {label}",
    "toast_airflow_sent": "Airflow target sent ({supply}/{extract} m³/h)",
    "toast_airflow_sent_coupled": "Airflow target sent ({value} m³/h)",
    "toast_airflow_off": "Turn-off command sent",
    "toast_mode_sent": "Sensor control sent",
    "toast_mode_manual_sent": "Manual mode sent",
    "toast_preset_sent": "Quick mode sent",
    "toast_intensive_on": "Intensive ventilation sent",
    "toast_intensive_off": "Intensive stop sent",
    "error_no_target_entity": "No controllable ventilation entity available."
  },
  "de": {
    "power_on_restore": "Lüftung einschalten ({value} m³/h)",
    "power_off": "Lüftung ausschalten",
    "link_toggle_aria": "Zu- und Abluft koppeln",
    "intensive_tooltip": "Übersteuert den Grundbetrieb vorübergehend mit maximaler Intensivlüftung bis zum Ablauf der eingestellten Laufzeit.",
    "sensor_auto_short": "Sensor",
    "sensor_manual_hint": "Für manuellen Betrieb aktiven Modus erneut wählen.",
    "sensor_tooltip": "In der Sensorregelung steuert das Gerät den Luftstrom automatisch anhand der gemessenen Raumluftqualität.",
    "source_measured": "Gemessen (Geräteautomatik)",
    "manual_override_preview": "→ Manuell",
    "measured_actual": "Gemessen {value}",
    "measured_short": "Gem. {value}",
    "measured_differs_note": "Gemessener Luftstrom weicht vom Sollwert ab",
    "measured_divergence_hint": "Sollwert vom Gerät übernommen; der gemessene Luftstrom weicht aktuell ab (z. B. Nachlauf, Frostschutz oder Mindeststufe).",
    "balance_apply": "Ausgleichen ({value})",
    "balance_apply_aria": "Zu- und Abluft auf {value} m³/h ausgleichen",
    "kpi_outdoor_temp": "Außen",
    "dehumidify_tooltip": "Zuluft ({supply} g/m³) ist trockener als Raumluft ({extract} g/m³) – Lüften senkt die Raumfeuchte.",
    "hrv_fans_stopped": "Der WRG-Wirkungsgrad ist nicht verfügbar, solange der Zu- oder Abluftlüfter steht.",
    "hrv_missing": "Warten auf Temperatur- und Luftstromwerte.",
    "filter_due": "Filterwechsel fällig",
    "tile_alerts_aria": "{count} Hinweise: {label}",
    "toast_airflow_sent": "Ziel-Luftstrom gesendet ({supply}/{extract} m³/h)",
    "toast_airflow_sent_coupled": "Ziel-Luftstrom gesendet ({value} m³/h)",
    "toast_airflow_off": "Ausschaltbefehl gesendet",
    "toast_mode_sent": "Sensorregelung gesendet",
    "toast_mode_manual_sent": "Manueller Betrieb gesendet",
    "toast_preset_sent": "Schnellmodus gesendet",
    "toast_intensive_on": "Intensivlüftung gesendet",
    "toast_intensive_off": "Intensiv-Stopp gesendet",
    "error_no_target_entity": "Keine steuerbare Lüftungsentität verfügbar."
  }
} as const;
export type RoomCardI18nKey = keyof typeof ROOM_CARD_I18N.en;
