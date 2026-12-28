/**
 * Shared airflow and fan animation timing helpers.
 *
 * Pure and Lit-free so heat-recovery schematics, architectural cross-sections,
 * room cards, and WAAPI animation controllers share identical speed mappings
 * without pulling Lit into lightweight modules.
 */

const _FLOW_DURATION_BUCKETS_S = [2.8, 2.3, 1.8, 1.3, 0.8] as const;
const _DEFAULT_MAX_AIRFLOW = 100;

/** Base single-revolution period (ms) for fan rotor WAAPI animations at `playbackRate = 1`. */
export const FAN_BASE_DURATION_MS = 4000;

/** Base single-cycle period (ms) for airflow dash WAAPI animations at `playbackRate = 1`. */
export const FLOW_BASE_DURATION_MS = 2400;

/**
 * Maximum safe playback rate for 4-blade fan icons (`4000 ms / 2.5 = 1600 ms/rev`),
 * keeping blade-pass frequency at `2.5 Hz` (strictly under WCAG 2.3.1's `3 Hz` limit).
 */
export const MAX_SAFE_FAN_RATE = 2.5;

const _MIN_FAN_RATE = 0.35;
const _MIN_FLOW_RATE = 0.35;
const _MAX_FLOW_RATE = 2.5;

/**
 * Compute continuous WAAPI `playbackRate` for a spinning fan icon proportional to airflow.
 *
 * Returns `0` when airflow is unknown or stopped, and caps strictly at
 * `MAX_SAFE_FAN_RATE` (`2.5`) so rotation stays safely below WCAG 2.3.1's 3 Hz limit.
 */
export function fanPlaybackRate(
  flow: number | null | undefined,
  maxAirflow: number = _DEFAULT_MAX_AIRFLOW,
): number {
  if (typeof flow !== "number" || !Number.isFinite(flow) || flow <= 0) return 0;
  const cap = Number.isFinite(maxAirflow) && maxAirflow > 0 ? maxAirflow : _DEFAULT_MAX_AIRFLOW;
  const ratio = Math.min(1, flow / cap);
  return Math.min(MAX_SAFE_FAN_RATE, _MIN_FAN_RATE + ratio * (MAX_SAFE_FAN_RATE - _MIN_FAN_RATE));
}

/**
 * Compute continuous WAAPI `playbackRate` for SVG airflow dash lines proportional to airflow.
 *
 * Returns `0` when airflow is unknown or zero (stopped ducts stay static).
 */
export function flowPlaybackRate(
  flow: number | null | undefined,
  maxAirflow: number = _DEFAULT_MAX_AIRFLOW,
): number {
  if (typeof flow !== "number" || !Number.isFinite(flow) || flow <= 0) return 0;
  const cap = Number.isFinite(maxAirflow) && maxAirflow > 0 ? maxAirflow : _DEFAULT_MAX_AIRFLOW;
  const ratio = Math.min(1, flow / cap);
  return _MIN_FLOW_RATE + ratio * (_MAX_FLOW_RATE - _MIN_FLOW_RATE);
}

/**
 * Compute quantized flow animation duration in seconds proportional to airflow.
 *
 * Quantizes into 5 speed buckets so minor sensor-control fluctuations do not
 * trigger jarring CSS animation phase jumps. Returns `null` when flow is
 * unknown or zero (stopped ducts and arrows stay static).
 */
export function flowAnimationDurationSeconds(
  flow: number | null | undefined,
  maxAirflow: number,
): number | null {
  if (typeof flow !== "number" || !Number.isFinite(flow) || flow <= 0) return null;
  const cap = Number.isFinite(maxAirflow) && maxAirflow > 0 ? maxAirflow : _DEFAULT_MAX_AIRFLOW;
  const ratio = Math.min(1, flow / cap);
  const bucket = Math.round(ratio * (_FLOW_DURATION_BUCKETS_S.length - 1));
  return _FLOW_DURATION_BUCKETS_S[bucket];
}
