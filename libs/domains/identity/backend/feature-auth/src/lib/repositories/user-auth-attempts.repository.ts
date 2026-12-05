import { UserAuthAttemptEntity, type UserAuthAttemptFactor } from '@forepath/identity/backend';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

export interface EmailSendLimit {
  /** Minimum time between two emails of the factor. */
  minIntervalMs: number;
  /** Maximum emails per window. */
  maxPerWindow: number;
  windowMs: number;
}

/** Per-account failure / send counters (`user_auth_attempts`). Increments are atomic upserts. */
@Injectable()
export class UserAuthAttemptsRepository {
  constructor(
    @InjectRepository(UserAuthAttemptEntity)
    private readonly repository: Repository<UserAuthAttemptEntity>,
  ) {}

  async find(userId: string, factor: UserAuthAttemptFactor): Promise<UserAuthAttemptEntity | null> {
    return this.repository.findOne({ where: { userId, factor } });
  }

  /** Atomically counts one more failure; returns the new number of consecutive failures. */
  async incrementFailures(userId: string, factor: UserAuthAttemptFactor, at: Date): Promise<number> {
    const rows: Array<{ failure_count: number | string }> = await this.repository.query(
      `INSERT INTO "user_auth_attempts" ("user_id", "factor", "failure_count", "last_event_at")
       VALUES ($1, $2, 1, $3)
       ON CONFLICT ("user_id", "factor") DO UPDATE
       SET "failure_count" = "user_auth_attempts"."failure_count" + 1, "last_event_at" = EXCLUDED."last_event_at"
       RETURNING "failure_count"`,
      [userId, factor, at],
    );

    return Number(rows?.[0]?.failure_count ?? 1);
  }

  async setLockedUntil(userId: string, factor: UserAuthAttemptFactor, lockedUntil: Date): Promise<void> {
    await this.repository.update({ userId, factor }, { lockedUntil });
  }

  /** Clears the counter (successful authentication). */
  async reset(userId: string, factor: UserAuthAttemptFactor): Promise<void> {
    await this.repository.delete({ userId, factor });
  }

  /**
   * Atomically reserves one email send: false when the last email of this factor is younger than
   * `limit.minIntervalMs` or the window already holds `limit.maxPerWindow` emails.
   */
  async tryReserveEmailSend(
    userId: string,
    factor: UserAuthAttemptFactor,
    at: Date,
    limit: EmailSendLimit,
  ): Promise<boolean> {
    const windowStartedBefore = new Date(at.getTime() - limit.windowMs);
    const lastSentBefore = new Date(at.getTime() - limit.minIntervalMs);
    const rows: unknown[] = await this.repository.query(
      `INSERT INTO "user_auth_attempts" ("user_id", "factor", "failure_count", "window_started_at", "last_event_at")
       VALUES ($1, $2, 1, $3, $3)
       ON CONFLICT ("user_id", "factor") DO UPDATE
       SET "failure_count" = CASE
             WHEN "user_auth_attempts"."window_started_at" IS NULL OR "user_auth_attempts"."window_started_at" <= $4 THEN 1
             ELSE "user_auth_attempts"."failure_count" + 1
           END,
           "window_started_at" = CASE
             WHEN "user_auth_attempts"."window_started_at" IS NULL OR "user_auth_attempts"."window_started_at" <= $4 THEN $3
             ELSE "user_auth_attempts"."window_started_at"
           END,
           "last_event_at" = $3
       WHERE ("user_auth_attempts"."last_event_at" IS NULL OR "user_auth_attempts"."last_event_at" <= $5)
         AND (
           "user_auth_attempts"."window_started_at" IS NULL
           OR "user_auth_attempts"."window_started_at" <= $4
           OR "user_auth_attempts"."failure_count" < $6
         )
       RETURNING "failure_count"`,
      [userId, factor, at, windowStartedBefore, lastSentBefore, limit.maxPerWindow],
    );

    return Array.isArray(rows) && rows.length > 0;
  }

  /** Gives a reserved send back (the email could not be enqueued). */
  async releaseEmailSend(userId: string, factor: UserAuthAttemptFactor): Promise<void> {
    await this.repository.query(
      `UPDATE "user_auth_attempts"
       SET "failure_count" = GREATEST("failure_count" - 1, 0), "last_event_at" = NULL
       WHERE "user_id" = $1 AND "factor" = $2`,
      [userId, factor],
    );
  }
}
