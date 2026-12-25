/**
 * AUTO-GENERATED from `custom_components/meltem_ventilation/locale/*.json`.
 *
 * Do NOT edit by hand — run `python3 tools/sync_translations.py` (or `make i18n-sync`).
 */

export const FILTER_MAINTENANCE_CARD_I18N = {
  "en": {
    "title": "Filter maintenance",
    "filters_due_count": "{count} due",
    "filters_soon_count": "{count} due soon",
    "filters_partial_ok": "{ok}/{total} OK",
    "filters_all_ok": "All OK",
    "filter_due": "Change due",
    "filter_days_left": "{days} d left",
    "filter_due_date": "~{date}",
    "filter_hours": "Unit {op} h",
    "filter_hours_years": "Unit {years} yr",
    "filter_motor_hours": "Fan {fan} h",
    "filter_motor_hours_years": "Fan {years} yr",
    "filter_bar_aria": "{unit}: Filter usage"
  },
  "de": {
    "title": "Filterwartung",
    "filters_due_count": "{count} fällig",
    "filters_soon_count": "{count} bald fällig",
    "filters_partial_ok": "{ok}/{total} OK",
    "filters_all_ok": "Alle OK",
    "filter_due": "Wechsel fällig",
    "filter_days_left": "Noch {days} T.",
    "filter_due_date": "ca. {date}",
    "filter_hours": "Gerät {op} h",
    "filter_hours_years": "Gerät {years} J.",
    "filter_motor_hours": "Lüfter {fan} h",
    "filter_motor_hours_years": "Lüfter {years} J.",
    "filter_bar_aria": "{unit}: Filterstand"
  }
} as const;
export type FilterMaintenanceCardI18nKey = keyof typeof FILTER_MAINTENANCE_CARD_I18N.en;
