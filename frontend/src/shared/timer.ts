/**
 * Node-safe timer helper shared by controllers, components, toast, and cards.
 */

export function unrefTimer(timer: unknown): void {
  const handle = timer as { unref?: () => void } | null;
  handle?.unref?.();
}
