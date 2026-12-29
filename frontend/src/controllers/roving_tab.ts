/**
 * Pure headless WAI-ARIA roving-tabindex keyboard navigation helpers
 * with RTL arrow mirroring, Home/End support, and disabled-tab skipping.
 */

export type RovingOrientation = "horizontal" | "vertical" | "both";

export interface RovingTabOptions<TKey> {
  readonly orientation?: RovingOrientation;
  /** Explicit RTL override; auto-detected from `dirElement` / event target when omitted. */
  readonly rtl?: boolean;
  /** Optional element (e.g. card host) whose computed `direction` determines RTL layout. */
  readonly dirElement?: Element | null;
  /** Optional predicate returning `true` for disabled/non-interactive tabs to skip. */
  readonly isDisabled?: (key: TKey, index: number) => boolean;
}

/**
 * Compute the next index for a WAI-ARIA roving-tabindex tablist/group keydown
 * (`ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown`/`Home`/`End`), mirroring
 * horizontal arrows in RTL layouts and skipping disabled entries, or `null` if unhandled.
 */
export function resolveNextTabIndex(
  key: string,
  currentIndex: number,
  count: number,
  orientation: RovingOrientation = "horizontal",
  rtl = false,
  isIndexDisabled?: (index: number) => boolean,
): number | null {
  if (!Number.isInteger(count) || count <= 0) return null;
  const allowHoriz = orientation === "horizontal" || orientation === "both";
  const allowVert = orientation === "vertical" || orientation === "both";
  const nextHorizKey = rtl ? "ArrowLeft" : "ArrowRight";
  const prevHorizKey = rtl ? "ArrowRight" : "ArrowLeft";

  let step = 0;
  let startIndex = 0;
  if ((allowHoriz && key === nextHorizKey) || (allowVert && key === "ArrowDown")) {
    step = 1;
    startIndex = currentIndex >= 0 ? (currentIndex + 1) % count : 0;
  } else if ((allowHoriz && key === prevHorizKey) || (allowVert && key === "ArrowUp")) {
    step = -1;
    startIndex = currentIndex >= 0 ? (currentIndex - 1 + count) % count : count - 1;
  } else if (key === "Home") {
    step = 1;
    startIndex = 0;
  } else if (key === "End") {
    step = -1;
    startIndex = count - 1;
  } else {
    return null;
  }

  if (!isIndexDisabled) return startIndex;
  for (let offset = 0; offset < count; offset += 1) {
    const idx = (((startIndex + offset * step) % count) + count) % count;
    if (!isIndexDisabled(idx)) {
      return idx;
    }
  }
  return null;
}

function _isElementRtl(el: Element): boolean {
  if (typeof getComputedStyle === "function" && getComputedStyle(el).direction === "rtl") {
    return true;
  }
  try {
    if (typeof el.matches === "function" && el.matches(":dir(rtl)")) {
      return true;
    }
  } catch {
    // Environments without `:dir()` CSS selector support fall through to `[dir]` inspection.
  }
  const dirAttr = (el.closest("[dir]")?.getAttribute("dir") ?? "").trim().toLowerCase();
  if (dirAttr) {
    return dirAttr === "rtl";
  }
  return false;
}

function _isRtlTarget(target: EventTarget | null, dirElement?: Element | null): boolean {
  const el =
    dirElement ?? (typeof Element !== "undefined" && target instanceof Element ? target : null);
  if (el && _isElementRtl(el)) {
    return true;
  }
  const docEl =
    el?.ownerDocument?.documentElement ??
    (typeof document !== "undefined" ? document.documentElement : null);
  if (!docEl) return false;
  if (docEl.dir.trim().toLowerCase() === "rtl") return true;
  return typeof getComputedStyle === "function" && getComputedStyle(docEl).direction === "rtl";
}

/**
 * Handle roving-tabindex keyboard navigation over an ordered list of keys,
 * calling `ev.preventDefault()` and `onSelect(nextKey, nextIndex)` when moved.
 */
export function handleRovingTabKeydown<TKey>(
  ev: KeyboardEvent,
  keys: readonly TKey[],
  currentKey: TKey,
  onSelect: (nextKey: TKey, nextIndex: number) => void,
  options: RovingTabOptions<TKey> = {},
): boolean {
  if (
    ev.defaultPrevented ||
    ev.isComposing ||
    ev.altKey ||
    ev.ctrlKey ||
    ev.metaKey ||
    ev.shiftKey
  ) {
    return false;
  }
  const curIdx = keys.indexOf(currentKey);
  if (curIdx < 0) return false;
  const isRtl = options.rtl ?? _isRtlTarget(ev.currentTarget ?? ev.target, options.dirElement);
  const isDisabled = options.isDisabled;
  const nextIdx = resolveNextTabIndex(
    ev.key,
    curIdx,
    keys.length,
    options.orientation ?? "horizontal",
    isRtl,
    isDisabled ? (idx) => isDisabled(keys[idx], idx) : undefined,
  );
  if (nextIdx === null) return false;
  ev.preventDefault();
  onSelect(keys[nextIdx], nextIdx);
  return true;
}
