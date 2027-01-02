/**
 * AUTO-GENERATED from `custom_components/meltem_ventilation/locale/*.json`.
 *
 * Do NOT edit by hand — run `python3 tools/sync_translations.py` (or `make i18n-sync`).
 */

export const ERRORS_UI_I18N = {
  "en": {
    "unauthorized": "Unauthorized",
    "not_found": "Not found",
    "invalid_format": "Invalid request format",
    "home_assistant_error": "Home Assistant error",
    "unknown_error": "Unknown error",
    "unknown_command": "Unknown command",
    "service_validation_error": "Invalid service parameters",
    "too_many_subscriptions": "Maximum Meltem subscriptions per connection reached",
    "not_loaded": "Meltem integration is not loaded",
    "invalid_unit": "Meltem unit not found",
    "invalid_input": "Invalid input",
    "already_running": "Self-test already running",
    "store_unavailable": "Filter maintenance store is unavailable",
    "timeout": "Request timed out",
    "connection_lost": "Connection to Home Assistant lost"
  },
  "de": {
    "unauthorized": "Nicht autorisiert",
    "not_found": "Nicht gefunden",
    "invalid_format": "Ungültiges Anfrageformat",
    "home_assistant_error": "Home-Assistant-Fehler",
    "unknown_error": "Unbekannter Fehler",
    "unknown_command": "Unbekannter Befehl",
    "service_validation_error": "Ungültige Dienstparameter",
    "too_many_subscriptions": "Maximale Anzahl an Meltem-Abonnements pro Verbindung erreicht",
    "not_loaded": "Die Meltem-Integration ist nicht geladen",
    "invalid_unit": "Meltem-Gerät nicht gefunden",
    "invalid_input": "Ungültige Eingabe",
    "already_running": "Selbsttest läuft bereits",
    "store_unavailable": "Filterwartungsspeicher ist nicht verfügbar",
    "timeout": "Zeitüberschreitung der Anfrage",
    "connection_lost": "Verbindung zu Home Assistant verloren"
  }
} as const;
export type ErrorsUiI18nKey = keyof typeof ERRORS_UI_I18N.en;
