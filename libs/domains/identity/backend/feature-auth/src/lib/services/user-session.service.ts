import { createHash, randomBytes, randomUUID } from 'node:crypto';

import {
  getAuthenticationMethod,
  type IdentityRefreshSessionAmr,
  type IdentityRefreshSessionEntity,
  type IdentityRefreshSessionRevokedReason,
  type UserEntity,
} from '@forepath/identity/backend';
import { DEFAULT_TENANT, getTenantIdOrDefault } from '@forepath/shared/backend';
import { issueCsrfToken, verifyCsrfToken } from '@forepath/shared/backend/util-security';
import { ACCESS_TOKEN_TTL_SECONDS, SESSION_REFRESH_INVALID_CODE } from '@forepath/shared/shared/util-security';
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { IdentityAppsRepository } from '../repositories/identity-apps.repository';
import { PersonalAccessTokensRepository } from '../repositories/personal-access-tokens.repository';
import { RefreshSessionsRepository } from '../repositories/refresh-sessions.repository';
import { UsersRepository } from '../repositories/users.repository';
import {
  getSessionAbsoluteTtlSeconds,
  getSessionIdleTtlSeconds,
  REFRESH_TOKEN_REUSE_GRACE_MS,
  resolveCsrfSecret,
} from '../utils/session-config.util';
import type { IssuedSessionTokens } from '../utils/session-transport.util';
import { isInteractiveAmrAllowedForMethod } from '../utils/users-jwt-session.util';

/** Prefix of interactive refresh tokens (`fp_rs_` + 32 random bytes, base64url). */
export const REFRESH_TOKEN_PREFIX = 'fp_rs_';

const REFRESH_TOKEN_PATTERN = /^fp_rs_[A-Za-z0-9_-]{43}$/;

/** Revocation lookups of access JWTs (`sid`) are cached this long in-process; local revocations apply immediately. */
export const SESSION_STATE_CACHE_TTL_MS = 30_000;

const SESSION_STATE_CACHE_MAX_ENTRIES = 10_000;
/** Probability of an opportunistic cleanup of expired session rows per sign-in. */
const CLEANUP_PROBABILITY = 0.02;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * What ends together with the interactive sessions:
 * - `interactive`: refresh sessions and access JWTs (token version bump), e.g. after a second-factor change
 * - `credentials`: additionally every identity app session (password change); PATs stay
 * - `all`: additionally every personal access token (logout everywhere, password reset, account lock)
 */
export type UserSessionInvalidationScope = 'interactive' | 'credentials' | 'all';

export interface RefreshUserSessionOptions {
  /** CSRF check of cookie-transport refreshes; receives the session id and throws when the request must be refused. */
  assertCsrf?: (sessionId: string) => void;
}

export interface RefreshedUserSession {
  tokens: IssuedSessionTokens;
  user: UserEntity;
}

interface SessionStateCacheEntry {
  userId: string;
  revoked: boolean;
  absoluteExpiresAtMs: number;
  createdAtMs: number;
  checkedAtMs: number;
}

function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function generateRefreshToken(): string {
  return `${REFRESH_TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`;
}

function refreshInvalid(): never {
  throw new UnauthorizedException({
    message: 'Your session has ended. Please sign in again.',
    code: SESSION_REFRESH_INVALID_CODE,
  });
}

/**
 * Interactive console sessions of the `users` and `saml` authentication methods.
 *
 * A sign-in creates a refresh session (row id = session id = `sid` claim) and returns a short-lived access JWT
 * ({@link ACCESS_TOKEN_TTL_SECONDS}) plus a rotating refresh token. Every refresh rotates the token (compare-and-set).
 * The token rotated away last still yields an access token (without a new refresh token) for
 * {@link REFRESH_TOKEN_REUSE_GRACE_MS} so parallel tabs do not log each other out; presenting it later is treated as
 * theft and revokes the session. Sessions end after `SESSION_IDLE_TTL` without refresh and at the latest after
 * `SESSION_ABSOLUTE_TTL`.
 */
@Injectable()
export class UserSessionService {
  private readonly logger = new Logger(UserSessionService.name);
  private readonly stateCache = new Map<string, SessionStateCacheEntry>();
  private csrfSecret: string | null = null;

  constructor(
    private readonly sessions: RefreshSessionsRepository,
    private readonly usersRepository: UsersRepository,
    private readonly jwtService: JwtService,
    private readonly personalAccessTokensRepository: PersonalAccessTokensRepository,
    private readonly identityAppsRepository: IdentityAppsRepository,
  ) {}

  /** Starts a session for a freshly authenticated user and issues its first tokens. */
  async startSession(user: UserEntity, amr: IdentityRefreshSessionAmr): Promise<IssuedSessionTokens> {
    const now = new Date();
    const absoluteExpiresAt = new Date(now.getTime() + getSessionAbsoluteTtlSeconds() * 1000);
    const idleExpiresAt = new Date(now.getTime() + getSessionIdleTtlSeconds() * 1000);
    const refreshToken = generateRefreshToken();
    const session = await this.sessions.create({
      userId: user.id,
      tenantId: user.tenantId?.trim() || DEFAULT_TENANT,
      tokenHash: hashRefreshToken(refreshToken),
      amr,
      tokenVersion: user.tokenVersion ?? 0,
      lastUsedAt: now,
      idleExpiresAt: idleExpiresAt < absoluteExpiresAt ? idleExpiresAt : absoluteExpiresAt,
      absoluteExpiresAt,
    });

    this.rememberState(session);

    if (Math.random() < CLEANUP_PROBABILITY) {
      this.sessions.deleteExpired(new Date(now.getTime() - DAY_MS)).catch(() => {
        /* best effort */
      });
    }

    return this.issueTokens(user, session, now, refreshToken);
  }

  /**
   * Rotates a refresh token. Throws 401 `SESSION_REFRESH_INVALID` for unknown, expired, revoked or reused tokens and
   * when the account may no longer sign in; reuse outside the grace window revokes the whole session.
   */
  async refresh(refreshToken: unknown, options: RefreshUserSessionOptions = {}): Promise<RefreshedUserSession> {
    if (typeof refreshToken !== 'string' || !REFRESH_TOKEN_PATTERN.test(refreshToken)) {
      refreshInvalid();
    }

    const now = new Date();
    const presentedHash = hashRefreshToken(refreshToken);
    const current = await this.sessions.findByTokenHash(presentedHash);

    if (!current) {
      return this.refreshWithPreviousToken(presentedHash, now, options);
    }

    if (current.revokedAt) {
      refreshInvalid();
    }

    options.assertCsrf?.(current.id);
    await this.assertNotExpired(current, now);

    const user = await this.loadEligibleUser(current);
    const nextToken = generateRefreshToken();
    const idleExpiresAt = this.nextIdleExpiry(current, now);
    const rotated = await this.sessions.rotate(
      current.id,
      presentedHash,
      hashRefreshToken(nextToken),
      now,
      idleExpiresAt,
    );

    if (!rotated) {
      // A parallel refresh of the same token won the compare-and-set: that tab got the new token, this one gets an
      // access token only (same rule as the grace window).
      const latest = await this.sessions.findById(current.id);

      if (latest && !latest.revokedAt && latest.previousTokenHash === presentedHash && this.withinGrace(latest, now)) {
        return { tokens: this.issueTokens(user, latest, now), user };
      }

      refreshInvalid();
    }

    return {
      tokens: this.issueTokens(user, current, now, nextToken),
      user,
    };
  }

  /** Ends one session (logout); access JWTs carrying its `sid` are rejected from now on. */
  async revokeSession(sessionId: string, reason: IdentityRefreshSessionRevokedReason): Promise<void> {
    await this.sessions.revoke(sessionId, reason);
    this.markRevoked((entry, id) => id === sessionId);
  }

  /** Ends every interactive session of the user (refresh sessions only; see {@link invalidateUserSessions}). */
  async revokeAllRefreshSessions(userId: string, reason: IdentityRefreshSessionRevokedReason): Promise<void> {
    await this.sessions.revokeAllForUser(userId, reason);
    this.markRevoked((entry) => entry.userId === userId);
  }

  /**
   * Invalidates outstanding credentials of a user: bumps the token version (all access JWTs, incl. PAT / app JWTs,
   * must be re-issued), revokes the refresh sessions and, depending on `scope`, app sessions and PATs.
   * Returns the new token version.
   */
  async invalidateUserSessions(
    userId: string,
    scope: UserSessionInvalidationScope,
    reason: IdentityRefreshSessionRevokedReason,
  ): Promise<number> {
    const tokenVersion = await this.usersRepository.incrementTokenVersion(userId);

    await this.revokeAllRefreshSessions(userId, reason);

    if (scope === 'credentials' || scope === 'all') {
      await this.identityAppsRepository.deleteSessionsForUser(userId);
    }

    if (scope === 'all') {
      await this.personalAccessTokensRepository.revokeAllForUser(userId, new Date());
    }

    return tokenVersion;
  }

  /** Throws 401 when the session behind an access JWT's `sid` was revoked or ended (cached briefly). */
  async assertSessionActive(sessionId: string, userId: string): Promise<void> {
    if (!(await this.isSessionActive(sessionId, userId))) {
      throw new UnauthorizedException('Session is no longer valid.');
    }
  }

  async isSessionActive(sessionId: string, userId: string): Promise<boolean> {
    const state = await this.loadState(sessionId);

    return Boolean(state && !state.revoked && state.userId === userId && state.absoluteExpiresAtMs > Date.now());
  }

  /** Sign-in time of the session (step-up age checks); null when unknown or not the user's session. */
  async getSessionStartedAt(sessionId: string, userId: string): Promise<Date | null> {
    const state = await this.loadState(sessionId);

    if (!state || state.revoked || state.userId !== userId) {
      return null;
    }

    return new Date(state.createdAtMs);
  }

  /** Verifies the CSRF token of a cookie-authenticated request against the session it belongs to. */
  verifyCsrfToken(sessionId: string, token: unknown): boolean {
    return verifyCsrfToken(this.getCsrfSecret(), sessionId, token);
  }

  private async refreshWithPreviousToken(
    presentedHash: string,
    now: Date,
    options: RefreshUserSessionOptions,
  ): Promise<RefreshedUserSession> {
    const session = await this.sessions.findByPreviousTokenHash(presentedHash);

    if (!session || session.revokedAt) {
      refreshInvalid();
    }

    options.assertCsrf?.(session.id);

    if (!this.withinGrace(session, now)) {
      await this.revokeSession(session.id, 'reuse');
      this.logger.warn(`Refresh token reuse detected; revoked session ${session.id} of user ${session.userId}`);
      refreshInvalid();
    }

    await this.assertNotExpired(session, now);

    const user = await this.loadEligibleUser(session);

    return { tokens: this.issueTokens(user, session, now), user };
  }

  private withinGrace(session: IdentityRefreshSessionEntity, now: Date): boolean {
    const rotatedAtMs = session.rotatedAt?.getTime();

    return rotatedAtMs !== undefined && now.getTime() - rotatedAtMs <= REFRESH_TOKEN_REUSE_GRACE_MS;
  }

  private async assertNotExpired(session: IdentityRefreshSessionEntity, now: Date): Promise<void> {
    if (session.absoluteExpiresAt.getTime() <= now.getTime() || session.idleExpiresAt.getTime() <= now.getTime()) {
      await this.revokeSession(session.id, 'expired');
      refreshInvalid();
    }
  }

  private nextIdleExpiry(session: IdentityRefreshSessionEntity, now: Date): Date {
    const idle = new Date(now.getTime() + getSessionIdleTtlSeconds() * 1000);

    return idle < session.absoluteExpiresAt ? idle : session.absoluteExpiresAt;
  }

  /**
   * The account behind a session must still be allowed to sign in the way the session started: exists, not locked,
   * same tenant, unchanged token version, sign-in method still enabled (and for password sessions: still a confirmed
   * password account). Otherwise the session is revoked.
   */
  private async loadEligibleUser(session: IdentityRefreshSessionEntity): Promise<UserEntity> {
    if (session.tenantId !== getTenantIdOrDefault()) {
      // Wrong tenant on the request (e.g. a missing tenant header): refuse without ending the session.
      refreshInvalid();
    }

    const user = await this.usersRepository.findById(session.userId);
    const eligible =
      !!user &&
      !user.lockedAt &&
      (user.tenantId?.trim() || DEFAULT_TENANT) === session.tenantId &&
      (user.tokenVersion ?? 0) === session.tokenVersion &&
      isInteractiveAmrAllowedForMethod([session.amr], getAuthenticationMethod()) &&
      (session.amr === 'pwd' ? Boolean(user.passwordHash && user.emailConfirmedAt) : user.externalProvider === 'saml');

    if (!eligible || !user) {
      await this.revokeSession(session.id, 'account_invalid');
      refreshInvalid();
    }

    return user;
  }

  private issueTokens(
    user: UserEntity,
    session: Pick<IdentityRefreshSessionEntity, 'id' | 'amr' | 'absoluteExpiresAt'>,
    now: Date,
    refreshToken?: string,
  ): IssuedSessionTokens {
    const accessToken = this.jwtService.sign(
      {
        sub: user.id,
        email: user.email,
        roles: [user.role],
        amr: [session.amr],
        tv: user.tokenVersion ?? 0,
        sid: session.id,
      },
      { expiresIn: ACCESS_TOKEN_TTL_SECONDS, jwtid: randomUUID() },
    );

    return {
      accessToken,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      csrfToken: issueCsrfToken(this.getCsrfSecret(), session.id),
      sessionId: session.id,
      ...(refreshToken
        ? {
            refreshToken,
            refreshExpiresIn: Math.max(0, Math.floor((session.absoluteExpiresAt.getTime() - now.getTime()) / 1000)),
          }
        : {}),
    };
  }

  private getCsrfSecret(): string {
    this.csrfSecret ??= resolveCsrfSecret();

    return this.csrfSecret;
  }

  private async loadState(sessionId: string): Promise<SessionStateCacheEntry | null> {
    const cached = this.stateCache.get(sessionId);
    const nowMs = Date.now();

    if (cached && (cached.revoked || nowMs - cached.checkedAtMs < SESSION_STATE_CACHE_TTL_MS)) {
      return cached;
    }

    const session = await this.sessions.findById(sessionId);

    if (!session) {
      this.stateCache.delete(sessionId);

      return null;
    }

    return this.rememberState(session);
  }

  private rememberState(session: IdentityRefreshSessionEntity): SessionStateCacheEntry {
    if (this.stateCache.size >= SESSION_STATE_CACHE_MAX_ENTRIES) {
      this.stateCache.clear();
    }

    const entry: SessionStateCacheEntry = {
      userId: session.userId,
      revoked: Boolean(session.revokedAt),
      absoluteExpiresAtMs: session.absoluteExpiresAt.getTime(),
      createdAtMs: (session.createdAt ?? new Date()).getTime(),
      checkedAtMs: Date.now(),
    };

    this.stateCache.set(session.id, entry);

    return entry;
  }

  private markRevoked(matches: (entry: SessionStateCacheEntry, sessionId: string) => boolean): void {
    for (const [sessionId, entry] of this.stateCache) {
      if (matches(entry, sessionId)) {
        entry.revoked = true;
      }
    }
  }
}
