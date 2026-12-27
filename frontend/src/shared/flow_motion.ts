/**
 * Shared quantized airflow animation timing helper.
 *
 * Pure and Lit-free so both the heat-recovery exchanger schematic and the
 * whole-house architectural cross-section share identical speed buckets without
 * pulling Lit into lightweight modules.
 */

const _FLOW_DURATION_BUCKETS_S = [2.8, 2.3, 1.8, 1.3, 0.8] as const;
const _DEFAULT_MAX_AIRFLOW = 100;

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
