/**
 * Security relaxations (internal webhook hosts, plain HTTP, fallback keys, unauthenticated dashboards …) must only
 * ever apply to explicit development or test runs. An unset or unknown `NODE_ENV` counts as production: images that
 * forget to set it get the safe behaviour instead of silently running with every guard off.
 */
export function isDevelopmentLikeEnvironment(env: NodeJS.ProcessEnv = process.env): boolean {
  const nodeEnv = env.NODE_ENV?.trim().toLowerCase();

  if (nodeEnv === 'development' || nodeEnv === 'test') {
    return true;
  }

  // Jest workers without NODE_ENV still get the relaxed defaults; any explicit other value (production, staging, …)
  // keeps the production behaviour, also under jest.
  return !nodeEnv && env.JEST_WORKER_ID !== undefined;
}

/** Inverse of {@link isDevelopmentLikeEnvironment}: unset / unknown `NODE_ENV` is production. */
export function isProductionLikeEnvironment(env: NodeJS.ProcessEnv = process.env): boolean {
  return !isDevelopmentLikeEnvironment(env);
}
