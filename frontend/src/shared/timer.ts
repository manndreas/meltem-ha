/**
 * Cross-environment timer helper shared by controllers, components, toast, and cards.
 *
 * Calls Node-style `unref()` when present so active timers do not keep Node or
 * Vitest worker event loops alive, while safely no-oping on browser numeric
 * timer IDs and nullish handles.
 */

export type TimerHandle =
  | ReturnType<typeof setTimeout>
  | ReturnType<typeof setInterval>
  | number
  | { readonly unref: () => unknown }
  | null
  | undefined;

/**
 * Unref a Node/Vitest timer handle when supported and return the original
 * handle unchanged for convenient inline assignment.
 */
export function unrefTimer<T extends TimerHandle>(timer: T): T {
  if (
    typeof timer === "object" &&
    timer !== null &&
    "unref" in timer &&
    typeof timer.unref === "function"
  ) {
    timer.unref();
  }
  return timer;
}
