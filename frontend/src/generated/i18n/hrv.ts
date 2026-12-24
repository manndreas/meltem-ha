/**
 * AUTO-GENERATED from `custom_components/meltem_ventilation/locale/*.json`.
 *
 * Do NOT edit by hand — run `python3 tools/sync_translations.py` (or `make i18n-sync`).
 */

export const HRV_CARD_I18N = {
  "en": {
    "unsupported": "Heat recovery telemetry is available on -F, -FC, and O/VOC-AUL units with temperature sensors.",
    "side_outside": "Outside",
    "core_sub_spread_small": "ΔT < 2 °C",
    "core_sub_stopped": "Standby",
    "state_supply_only": "Supply only",
    "state_extract_only": "Extract only",
    "state_stopped": "Fans stopped",
    "frost_active": "Frost protection active — supply airflow reduced or paused.",
    "kpi_vs_room": "vs. room {delta}",
    "kpi_dehumidify": "Dehumidification",
    "dehumidify_yes": "Possible",
    "dehumidify_no": "Not possible",
    "dehumidify_drier": "{delta} g/m³ drier",
    "dehumidify_moister": "{delta} g/m³ moister",
    "dehumidify_equal": "Same moisture",
    "kpi_recovery_power": "Recovered heat",
    "status_ok": "Sensible heat recovery efficiency calculated from live temperatures and airflow.",
    "status_fans_stopped": "Efficiency is unavailable while supply or extract fan is stopped.",
    "status_missing": "Waiting for fresh temperature and airflow readings.",
    "status_unavailable": "Unit is currently unavailable.",
    "show_in_chart": "Show {unit} in climate history",
    "aria_temp_gain_open": "{label}: {value} — open {entity} details",
    "aria_schematic": "Heat exchanger schematic: outdoor {outdoor} to supply {supply}, extract {extract} to exhaust {exhaust}, heat recovery {hrv}."
  },
  "de": {
    "unsupported": "Wärmerückgewinnungs-Werte stehen auf -F-, -FC- und O/VOC-AUL-Geräten mit Temperatursensoren zur Verfügung.",
    "side_outside": "Außen",
    "core_sub_spread_small": "ΔT < 2 °C",
    "core_sub_stopped": "Aus",
    "state_supply_only": "Nur Zuluft",
    "state_extract_only": "Nur Abluft",
    "state_stopped": "Lüfter aus",
    "frost_active": "Frostschutz aktiv – Zuluftstrom reduziert oder pausiert.",
    "kpi_vs_room": "zur Raumluft {delta}",
    "kpi_dehumidify": "Entfeuchtung",
    "dehumidify_yes": "Möglich",
    "dehumidify_no": "Nicht möglich",
    "dehumidify_drier": "{delta} g/m³ trockener",
    "dehumidify_moister": "{delta} g/m³ feuchter",
    "dehumidify_equal": "Gleiche Feuchte",
    "kpi_recovery_power": "Rückgewonnene Wärme",
    "status_ok": "Sensibler WRG-Wirkungsgrad aus aktuellen Temperaturen und Luftströmen berechnet.",
    "status_fans_stopped": "Wirkungsgrad ist nicht verfügbar, solange Zu- oder Abluftlüfter stehen.",
    "status_missing": "Warte auf aktuelle Temperatur- und Luftstromwerte.",
    "status_unavailable": "Gerät ist derzeit nicht verfügbar.",
    "show_in_chart": "{unit} im Klimaverlauf anzeigen",
    "aria_temp_gain_open": "{label}: {value} – Details zu {entity} öffnen",
    "aria_schematic": "Wärmetauscher-Schema: Außenluft {outdoor} zu Zuluft {supply}, Abluft {extract} zu Fortluft {exhaust}, Wärmerückgewinnung {hrv}."
  }
} as const;
export type HrvCardI18nKey = keyof typeof HRV_CARD_I18N.en;
