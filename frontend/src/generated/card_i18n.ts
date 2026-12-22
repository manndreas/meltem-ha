/**
 * AUTO-GENERATED from `custom_components/meltem_ventilation/locale/*.json`.
 *
 * Do NOT edit by hand — run `python3 tools/sync_translations.py` (or `make i18n-sync`).
 */

export type CardLocale = "en" | "de";

export type CardI18nCatalog<K extends string> = Readonly<
  Record<CardLocale, Readonly<Record<K, string>>>
>;

export const COMMON_UI_I18N = {
  "en": {
    "retry": "Retry",
    "cancel": "Cancel",
    "confirm": "Confirm",
    "save": "Save",
    "reset": "Reset",
    "close": "Close",
    "loading": "Loading…",
    "unavailable": "Unavailable",
    "unknown": "Unknown",
    "open_details": "Open details",
    "no_units": "No Meltem units configured.",
    "unit_not_found": "Meltem unit not found.",
    "m3h_unit": "m³/h",
    "supply": "Supply",
    "extract": "Extract",
    "balanced": "Balanced",
    "off": "Off",
    "on": "On",
    "pending": "Sending…",
    "confirmed": "Confirmed",
    "mismatch": "Readback mismatch",
    "unconfirmed": "Unconfirmed",
    "unverifiable": "Not verifiable during intensive",
    "failed": "Command failed"
  },
  "de": {
    "retry": "Erneut versuchen",
    "cancel": "Abbrechen",
    "confirm": "Bestätigen",
    "save": "Speichern",
    "reset": "Zurücksetzen",
    "close": "Schließen",
    "loading": "Wird geladen…",
    "unavailable": "Nicht verfügbar",
    "unknown": "Unbekannt",
    "open_details": "Details öffnen",
    "no_units": "Keine Meltem-Geräte eingerichtet.",
    "unit_not_found": "Meltem-Gerät nicht gefunden.",
    "m3h_unit": "m³/h",
    "supply": "Zuluft",
    "extract": "Abluft",
    "balanced": "Ausgeglichen",
    "off": "Aus",
    "on": "Ein",
    "pending": "Wird gesendet…",
    "confirmed": "Bestätigt",
    "mismatch": "Abweichende Rückmeldung",
    "unconfirmed": "Unbestätigt",
    "unverifiable": "Bei Intensiv nicht prüfbar",
    "failed": "Befehl fehlgeschlagen"
  }
} as const;
export type CommonUiI18nKey = keyof typeof COMMON_UI_I18N.en;
