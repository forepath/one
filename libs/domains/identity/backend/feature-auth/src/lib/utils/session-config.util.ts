import { createHmac } from 'node:crypto';

import { assertStrongSigningSecret } from '@forepath/shared/backend/util-security';
import { ACCESS_TOKEN_TTL_SECONDS } from '@forepath/shared/shared/util-security';
import type { JwtModuleOptions } from '@nestjs/jwt';

import { isJwtTestContext, resolveJwtModuleSecret } from './resolve-jwt-module-secret';

/** Default `iss` of app-signed JWTs (`JWT_ISSUER`). */
export const DEFAULT_JWT_ISSUER = 'forepath';

/** Fallback `aud` when neither `JWT_AUDIENCE`, the module option nor `PRODUCT_NAME` is set. */
export const DEFAULT_JWT_AUDIENCE = 'forepath-api';

/** The only algorithm app-signed JWTs are signed and verified with. */
export const APP_JWT_ALGORITHM = 'HS256';

const SECONDS_PER_DAY = 24 * 60 * 60;

/** Defaults of the interactive session lifetimes. */
export const DEFAULT_SESSION_IDLE_TTL_SECONDS = 7 * SECONDS_PER_DAY;
export const DEFAULT_SESSION_ABSOLUTE_TTL_SECONDS = 30 * SECONDS_PER_DAY;
export const DEFAULT_APP_SESSION_ABSOLUTE_TTL_SECONDS = 90 * SECONDS_PER_DAY;

/** A rotated-away refresh token still yields an access token (no new refresh token) for this long (parallel tabs). */
export const REFRESH_TOKEN_REUSE_GRACE_MS = 30_000;

/** SAML sessions may create / widen PATs only this long after the sign-in (re-authentication as step-up). */
export const SAML_STEP_UP_MAX_SESSION_AGE_MS = 10 * 60 * 1000;

const CSRF_SECRET_DERIVATION_LABEL = 'forepath-session-csrf-secret-v1';

export type SessionCookieSameSite = 'Strict' | 'Lax' | 'None';

/**
 * Parses a duration in seconds: a plain number of seconds or a number with unit `s`, `m`, `h` or `d` (`7d`).
 * Invalid or non-positive values fall back to `fallbackSeconds`.
 */
export function parseSessionDurationSeconds(raw: string | undefined, fallbackSeconds: number): number {
  const value = raw?.trim().toLowerCase();

  if (!value) {
    return fallbackSeconds;
  }

  const match = /^(\d+)\s*([smhd]?)$/.exec(value);

  if (!match) {
    return fallbackSeconds;
  }

  const amount = Number(match[1]);
  const unit = match[2] || 's';
  const factor = unit === 'd' ? SECONDS_PER_DAY : unit === 'h' ? 3600 : unit === 'm' ? 60 : 1;
  const seconds = amount * factor;

  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : fallbackSeconds;
}

/** `SESSION_ABSOLUTE_TTL`: hard lifetime of an interactive session from its sign-in (default 30 days). */
export function getSessionAbsoluteTtlSeconds(env: NodeJS.ProcessEnv = process.env): number {
  return parseSessionDurationSeconds(env.SESSION_ABSOLUTE_TTL, DEFAULT_SESSION_ABSOLUTE_TTL_SECONDS);
}

/** `SESSION_IDLE_TTL`: sliding lifetime since the last refresh (default 7 days, never beyond the absolute lifetime). */
export function getSessionIdleTtlSeconds(env: NodeJS.ProcessEnv = process.env): number {
  return Math.min(
    parseSessionDurationSeconds(env.SESSION_IDLE_TTL, DEFAULT_SESSION_IDLE_TTL_SECONDS),
    getSessionAbsoluteTtlSeconds(env),
  );
}

/** `APP_SESSION_ABSOLUTE_TTL`: hard lifetime of an identity app session from its code exchange (default 90 days). */
export function getAppSessionAbsoluteTtlSeconds(env: NodeJS.ProcessEnv = process.env): number {
  return parseSessionDurationSeconds(env.APP_SESSION_ABSOLUTE_TTL, DEFAULT_APP_SESSION_ABSOLUTE_TTL_SECONDS);
}

/** `SESSION_COOKIE_SAMESITE` (`Strict` default, `Lax` or `None`; case-insensitive, unknown values → `Strict`). */
export function getSessionCookieSameSite(env: NodeJS.ProcessEnv = process.env): SessionCookieSameSite {
  const value = env.SESSION_COOKIE_SAMESITE?.trim().toLowerCase();

  if (value === 'lax') {
    return 'Lax';
  }

  if (value === 'none') {
    return 'None';
  }

  return 'Strict';
}

/** `JWT_ISSUER` (default `forepath`). */
export function resolveJwtIssuer(env: NodeJS.ProcessEnv = process.env): string {
  return env.JWT_ISSUER?.trim() || DEFAULT_JWT_ISSUER;
}

/**
 * `aud` of app-signed JWTs: `JWT_AUDIENCE`, else the product default passed by the auth module (e.g. `decabill`),
 * else a slug of `PRODUCT_NAME`, else {@link DEFAULT_JWT_AUDIENCE}. Products sharing a `JWT_SECRET` must use
 * different audiences so a token of one product is not accepted by the other.
 */
export function resolveJwtAudience(productDefault?: string, env: NodeJS.ProcessEnv = process.env): string {
  const explicit = env.JWT_AUDIENCE?.trim();

  if (explicit) {
    return explicit;
  }

  if (productDefault?.trim()) {
    return productDefault.trim();
  }

  const product = env.PRODUCT_NAME?.trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return product || DEFAULT_JWT_AUDIENCE;
}

/**
 * JwtModule options shared by the users, saml and oidc auth modules: HS256 only (pinned on sign and verify), `iss` and
 * `aud` signed and required, interactive access tokens live {@link ACCESS_TOKEN_TTL_SECONDS} unless the caller sets
 * a lifetime (PAT / app access tokens do).
 */
export function buildAppJwtModuleOptions(authenticationMethodLabel: string, jwtAudience?: string): JwtModuleOptions {
  const issuer = resolveJwtIssuer();
  const audience = resolveJwtAudience(jwtAudience);

  return {
    global: true,
    secret: resolveJwtModuleSecret(authenticationMethodLabel),
    signOptions: { algorithm: APP_JWT_ALGORITHM, expiresIn: ACCESS_TOKEN_TTL_SECONDS, issuer, audience },
    verifyOptions: { algorithms: [APP_JWT_ALGORITHM], issuer, audience },
  };
}

/**
 * Secret of the session CSRF tokens: `CSRF_SECRET` when set (at least 32 characters outside tests), otherwise derived
 * from `JWT_SECRET` with a distinct label, so the CSRF and JWT keys never coincide.
 */
export function resolveCsrfSecret(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = env.CSRF_SECRET?.trim();

  if (explicit) {
    if (!isJwtTestContext(env)) {
      assertStrongSigningSecret('CSRF_SECRET', explicit);
    }

    return explicit;
  }

  return createHmac('sha256', resolveJwtModuleSecret('session', env))
    .update(CSRF_SECRET_DERIVATION_LABEL)
    .digest('hex');
}
