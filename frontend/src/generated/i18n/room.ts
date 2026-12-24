/**
 * AUTO-GENERATED from `custom_components/meltem_ventilation/locale/*.json`.
 *
 * Do NOT edit by hand — run `python3 tools/sync_translations.py` (or `make i18n-sync`).
 */

export const ROOM_CARD_I18N = {
  "en": {
    "power_on_restore": "Turn ventilation on ({value} m³/h)",
    "power_off": "Turn ventilation off",
    "link_mode_group": "Airflow slider mode",
    "link_coupled": "Coupled",
    "link_split": "Split",
    "link_coupled_aria": "Coupled — single balanced airflow slider",
    "link_split_aria": "Split — separate supply and extract sliders",
    "link_tooltip": "Switch between one balanced airflow slider and separate supply/extract sliders. Syncs with the Link supply and extract air switch.",
    "intensive_tooltip": "Temporarily overrides the base operating mode with maximum intensive airflow until the unit timer ends.",
    "sensor_auto_short": "Sensor",
    "sensor_manual_hint": "Click again to return to manual",
    "sensor_tooltip": "In sensor control mode, the unit regulates airflow automatically based on measured indoor air quality.",
    "source_measured": "Measured (unit-controlled)",
    "manual_override_preview": "→ Manual",
    "measured_actual": "Actual {value}",
    "balance_apply": "Balance ({value})",
    "balance_apply_aria": "Balance supply and extract to {value} m³/h",
    "kpi_outdoor_temp": "Outdoor",
    "dehumidify_tooltip": "Supply air ({supply} g/m³) is drier than room air ({extract} g/m³) — ventilating lowers indoor moisture.",
    "hrv_fans_stopped": "Heat recovery efficiency is unavailable while supply or extract fan is stopped.",
    "hrv_missing": "Waiting for temperature and airflow readings.",
    "filter_due": "Filter change due",
    "toast_airflow_sent": "Airflow target sent ({supply}/{extract} m³/h)",
    "toast_mode_sent": "Operating mode sent",
    "toast_preset_sent": "Quick mode sent",
    "toast_intensive_on": "Intensive start sent",
    "toast_intensive_off": "Intensive stop sent",
    "error_no_target_entity": "No target ventilation entity available."
  },
  "de": {
    "power_on_restore": "Lüftung einschalten ({value} m³/h)",
    "power_off": "Lüftung ausschalten",
    "link_mode_group": "Volumenstrom-Regler",
    "link_coupled": "Gekoppelt",
    "link_split": "Getrennt",
    "link_coupled_aria": "Gekoppelt – gemeinsamer Volumenstrom-Regler",
    "link_split_aria": "Getrennt – separate Zu- und Abluft-Regler",
    "link_tooltip": "Wechselt zwischen einem gemeinsamen Volumenstrom-Regler und getrennten Zu-/Abluft-Reglern. Synchron mit dem Schalter „Zu- und Abluft koppeln“.",
    "intensive_tooltip": "Übersteuert den Grundbetrieb vorübergehend mit maximaler Intensivlüftung bis zum Ablauf der eingestellten Laufzeit.",
    "sensor_auto_short": "Sensor",
    "sensor_manual_hint": "Erneut klicken für manuellen Betrieb",
    "sensor_tooltip": "In der Sensorregelung regelt das Gerät den Luftstrom automatisch anhand der gemessenen Raumluftqualität.",
    "source_measured": "Gemessen (Geräteautomatik)",
    "manual_override_preview": "→ Manuell",
    "measured_actual": "Ist {value}",
    "balance_apply": "Ausgleichen ({value})",
    "balance_apply_aria": "Zu- und Abluft auf {value} m³/h ausgleichen",
    "kpi_outdoor_temp": "Außen",
    "dehumidify_tooltip": "Zuluft ({supply} g/m³) ist trockener als Raumluft ({extract} g/m³) – Lüften senkt die Raumfeuchte.",
    "hrv_fans_stopped": "WRG-Wirkungsgrad ist nicht verfügbar, solange Zu- oder Abluftlüfter steht.",
    "hrv_missing": "Warte auf Temperatur- und Luftstromwerte.",
    "filter_due": "Filterwechsel fällig",
    "toast_airflow_sent": "Luftstrom-Ziel gesendet ({supply}/{extract} m³/h)",
    "toast_mode_sent": "Betriebsart gesendet",
    "toast_preset_sent": "Schnellmodus gesendet",
    "toast_intensive_on": "Intensiv-Start gesendet",
    "toast_intensive_off": "Intensiv-Stopp gesendet",
    "error_no_target_entity": "Keine Ziel-Lüftungsentität verfügbar."
  }
} as const;
export type RoomCardI18nKey = keyof typeof ROOM_CARD_I18N.en;
