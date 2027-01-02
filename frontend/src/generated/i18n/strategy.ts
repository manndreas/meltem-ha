/**
 * AUTO-GENERATED from `custom_components/meltem_ventilation/locale/*.json`.
 *
 * Do NOT edit by hand — run `python3 tools/sync_translations.py` (or `make i18n-sync`).
 */

export const STRATEGY_UI_I18N = {
  "en": {
    "default_title": "Meltem Ventilation",
    "error_dashboard": "Dashboard could not be loaded.",
    "error_view": "View could not be loaded.",
    "error_section": "Section could not be loaded.",
    "error_label": "Error",
    "error_hint": "Reload the page or verify that the Meltem Modbus integration is running in **Settings → Devices & services**.",
    "error_invalid_config": "Received an invalid configuration from Meltem Modbus.",
    "error_ws_unavailable": "Home Assistant WebSocket API is unavailable."
  },
  "de": {
    "default_title": "Meltem Lüftung",
    "error_dashboard": "Dashboard konnte nicht geladen werden.",
    "error_view": "Ansicht konnte nicht geladen werden.",
    "error_section": "Abschnitt konnte nicht geladen werden.",
    "error_label": "Fehler",
    "error_hint": "Seite neu laden oder unter **Einstellungen → Geräte & Dienste** prüfen, ob die Meltem-Modbus-Integration aktiv ist.",
    "error_invalid_config": "Ungültige Konfiguration von Meltem Modbus erhalten.",
    "error_ws_unavailable": "Home-Assistant-WebSocket-API ist nicht verfügbar."
  }
} as const;
export type StrategyUiI18nKey = keyof typeof STRATEGY_UI_I18N.en;
