import { USER_AUTH_FAILURE_THRESHOLD, type UserAuthAttemptFactor } from '@forepath/identity/backend';
import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';

import { AUTH_THROTTLED_CODE, AUTH_THROTTLED_MESSAGE } from '../constants/auth-error.constants';
import { type EmailSendLimit, UserAuthAttemptsRepository } from '../repositories/user-auth-attempts.repository';

/** Credential factors with a per-account failure counter. */
export type UserAuthFailureFactor = Extract<
  UserAuthAttemptFactor,
  'password' | 'second_factor' | 'password_reset' | 'email_confirmation'
>;

/** Security emails with a per-account send limit. */
export type UserAuthEmailFactor = Extract<UserAuthAttemptFactor, 'reset_email' | 'second_factor_email'>;

const MINUTE_MS = 60_000;
const MAX_LOCK_MS = 60 * MINUTE_MS;

/** Per-account limit of password reset and second-factor emails: at most one per minute and five per hour. */
export const SECURITY_EMAIL_SEND_LIMIT: EmailSendLimit = {
  minIntervalMs: MINUTE_MS,
  maxPerWindow: 5,
  windowMs: 60 * MINUTE_MS,
};

/**
 * Lock duration after `failures` consecutive failures: none below {@link USER_AUTH_FAILURE_THRESHOLD}, then
 * 1, 2, 4, … minutes, capped at one hour.
 */
export function computeUserAuthLockMs(failures: number): number {
  if (failures < USER_AUTH_FAILURE_THRESHOLD) {
    return 0;
  }

  const exponent = Math.min(failures - USER_AUTH_FAILURE_THRESHOLD, 16);

  return Math.min(2 ** exponent * MINUTE_MS, MAX_LOCK_MS);
}

/**
 * Per-account brute-force protection (in addition to the per-IP rate limiter): consecutive failures of a factor lock
 * that factor with exponential backoff; a success resets it. Security emails (reset codes, second-factor codes) are
 * limited per account so the endpoints cannot be used to flood an inbox.
 */
@Injectable()
export class UserAuthThrottleService {
  private readonly logger = new Logger(UserAuthThrottleService.name);

  constructor(private readonly attempts: UserAuthAttemptsRepository) {}

  /** Throws 429 `AUTH_THROTTLED` while the factor is locked. */
  async assertNotLocked(userId: string, factor: UserAuthFailureFactor): Promise<void> {
    const state = await this.attempts.find(userId, factor);
    const lockedUntilMs = state?.lockedUntil?.getTime() ?? 0;
    const remainingMs = lockedUntilMs - Date.now();

    if (remainingMs > 0) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: AUTH_THROTTLED_MESSAGE,
          code: AUTH_THROTTLED_CODE,
          retryAfterSeconds: Math.ceil(remainingMs / 1000),
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async recordFailure(userId: string, factor: UserAuthFailureFactor): Promise<void> {
    const now = new Date();
    const failures = await this.attempts.incrementFailures(userId, factor, now);
    const lockMs = computeUserAuthLockMs(failures);

    if (lockMs > 0) {
      await this.attempts.setLockedUntil(userId, factor, new Date(now.getTime() + lockMs));
      this.logger.warn(`Locked ${factor} of user ${userId} for ${lockMs / MINUTE_MS} min after ${failures} failures`);
    }
  }

  async recordSuccess(userId: string, factor: UserAuthFailureFactor): Promise<void> {
    await this.attempts.reset(userId, factor);
  }

  /** Reserves one security email; false when the per-account limit is reached (the caller skips sending). */
  async tryReserveEmail(userId: string, factor: UserAuthEmailFactor): Promise<boolean> {
    return this.attempts.tryReserveEmailSend(userId, factor, new Date(), SECURITY_EMAIL_SEND_LIMIT);
  }

  /** Returns a reservation when the email could not be enqueued. */
  async releaseEmail(userId: string, factor: UserAuthEmailFactor): Promise<void> {
    await this.attempts.releaseEmailSend(userId, factor);
  }
}
