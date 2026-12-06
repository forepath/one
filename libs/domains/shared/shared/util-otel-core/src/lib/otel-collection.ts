import { isOtelEffectivelyEnabled, resolveOtelRuntimeConfig } from './otel-runtime.config';

/**
 * Whether this process serves the HTTP API, derived from `QUEUE_ROLE` with the same semantics as
 * `shouldRunApiHttp(getQueueRole())` in util-queue (unset/empty = `all`; `api` and `all` serve HTTP).
 * Unknown values count as HTTP (util-queue falls back to `api` outside production and refuses to start in production).
 */
export function processServesHttpApi(env: NodeJS.ProcessEnv = process.env): boolean {
  const role = env['QUEUE_ROLE']?.trim().toLowerCase();

  if (!role) {
    return true;
  }

  return role !== 'worker' && role !== 'scheduler';
}

export interface ShouldCollectOtelDbMetricsOptions {
  env?: NodeJS.ProcessEnv;
  /** Override the `QUEUE_ROLE` derivation (e.g. when the caller already knows its role). */
  servesHttpApi?: boolean;
}

/**
 * Polling collectors (DB-backed gauges) should run only when OTEL is enabled (kill switch) and the process
 * serves the HTTP API: worker/scheduler replicas would export the same gauges again and double the DB load.
 */
export function shouldCollectOtelDbMetrics(options: ShouldCollectOtelDbMetricsOptions = {}): boolean {
  const env = options.env ?? process.env;

  if (!isOtelEffectivelyEnabled(resolveOtelRuntimeConfig(env))) {
    return false;
  }

  return options.servesHttpApi ?? processServesHttpApi(env);
}
