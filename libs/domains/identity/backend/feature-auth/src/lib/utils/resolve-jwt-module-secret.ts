import { assertStrongSigningSecret } from '@forepath/shared/backend/util-security';

/** Jest workers and `NODE_ENV=test` runs (CI often inherits `NODE_ENV=production`, so JEST_WORKER_ID counts too). */
export function isJwtTestContext(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === 'test' || env.JEST_WORKER_ID !== undefined;
}

/**
 * JwtModule.register() evaluates `secret` at module load time. Jest often runs with
 * NODE_ENV inherited from CI (e.g. production); use JEST_WORKER_ID to still apply a
 * dev-only default in test workers.
 *
 * Outside tests the secret must be at least 32 characters (HS256 keys need at least 128 bits of entropy).
 */
export function resolveJwtModuleSecret(
  authenticationMethodLabel: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const secret = env.JWT_SECRET?.trim();
  const isTestContext = isJwtTestContext(env);

  if (secret) {
    if (!isTestContext) {
      assertStrongSigningSecret('JWT_SECRET', secret);
    }

    return secret;
  }

  if (isTestContext) {
    return 'test-jwt-secret';
  }

  throw new Error(`JWT_SECRET must be set when AUTHENTICATION_METHOD=${authenticationMethodLabel}`);
}
