import { createHmac, timingSafeEqual } from 'crypto';

import {
  assertStrongSigningSecret,
  isProductionLikeEnvironment,
  MIN_SIGNING_SECRET_LENGTH,
} from '@forepath/shared/backend/util-security';

import { AGENT_CONTEXT_TOKEN_SECRET_ENV } from '../constants/agent-context.constants';

const TOKEN_DOMAIN = 'agenstra-context:v1';

/**
 * Secret used to derive per-agent context tokens; `null` disables the context MCP (prompt context is inlined).
 *
 * Production-like environments (unset / unknown `NODE_ENV`) require a dedicated, strong `AGENT_CONTEXT_TOKEN_SECRET`
 * (at least {@link MIN_SIGNING_SECRET_LENGTH} characters); the `ENCRYPTION_KEY` fallback only applies to development
 * and test runs, so the data encryption key is never reused as an HMAC key in production.
 */
export function resolveAgentContextTokenSecret(env: NodeJS.ProcessEnv = process.env): string | null {
  const dedicated = env[AGENT_CONTEXT_TOKEN_SECRET_ENV]?.trim();
  const production = isProductionLikeEnvironment(env);

  if (dedicated) {
    return production && dedicated.length < MIN_SIGNING_SECRET_LENGTH ? null : dedicated;
  }

  if (production) {
    return null;
  }

  const encryptionKey = env['ENCRYPTION_KEY']?.trim();

  return encryptionKey ? encryptionKey : null;
}

/**
 * Startup check: in production-like environments a configured `AGENT_CONTEXT_TOKEN_SECRET` must be strong.
 * @throws Error when the configured secret is too short
 * @returns a warning when the context MCP stays disabled because only the development fallback is available
 */
export function assertAgentContextTokenSecretConfiguration(env: NodeJS.ProcessEnv = process.env): string | null {
  if (!isProductionLikeEnvironment(env)) {
    return null;
  }

  const dedicated = env[AGENT_CONTEXT_TOKEN_SECRET_ENV]?.trim();

  if (dedicated) {
    assertStrongSigningSecret(AGENT_CONTEXT_TOKEN_SECRET_ENV, dedicated);

    return null;
  }

  return env['ENCRYPTION_KEY']?.trim()
    ? `${AGENT_CONTEXT_TOKEN_SECRET_ENV} is not set: the context MCP stays disabled (the ENCRYPTION_KEY fallback only applies to development and test).`
    : null;
}

/**
 * Deterministic per-agent token (survives manager restarts without persistence).
 * Bound to the agent's credential hash so a credential rotation also rotates the token.
 */
export function deriveAgentContextToken(secret: string, agentId: string, credentialHash: string): string {
  return createHmac('sha256', secret).update(`${TOKEN_DOMAIN}:${agentId}:${credentialHash}`).digest('base64url');
}

/** Constant-time token comparison. */
export function agentContextTokensEqual(expected: string, provided: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');

  return a.length === b.length && timingSafeEqual(a, b);
}
