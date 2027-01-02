/**
 * Meltem-local shared card pattern stylesheets (switches & native `<dialog>`).
 *
 * Re-exports the modular `MV_SWITCH_STYLES` and `MV_DIALOG_STYLES` sheets so
 * existing card imports stay stable while sharing one source of truth.
 */

export { MV_DIALOG_STYLES } from "./dialog.ts";
export { MV_SWITCH_STYLES } from "./forms.ts";
