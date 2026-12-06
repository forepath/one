import { Column, Entity, PrimaryColumn } from 'typeorm';

/**
 * Per-account counters for credential checks and outgoing security emails.
 *
 * - `password`, `second_factor`, `password_reset`, `email_confirmation`: consecutive failures; after
 *   {@link USER_AUTH_FAILURE_THRESHOLD} failures the factor is locked with exponential backoff (see `user-auth-attempts`).
 * - `reset_email`, `second_factor_email`: send counters (minimum interval and hourly cap per account).
 */
export type UserAuthAttemptFactor =
  | 'password'
  | 'second_factor'
  | 'password_reset'
  | 'email_confirmation'
  | 'reset_email'
  | 'second_factor_email';

/** Failures that are free before the backoff starts. */
export const USER_AUTH_FAILURE_THRESHOLD = 5;

@Entity('user_auth_attempts')
export class UserAuthAttemptEntity {
  @PrimaryColumn({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @PrimaryColumn({ type: 'varchar', length: 32, name: 'factor' })
  factor!: UserAuthAttemptFactor;

  /** Consecutive failures (failure factors) or events in the current window (email factors). */
  @Column({ type: 'int', name: 'failure_count', default: 0 })
  failureCount!: number;

  @Column({ type: 'timestamp', name: 'locked_until', nullable: true })
  lockedUntil?: Date | null;

  /** Start of the current hourly window (email factors). */
  @Column({ type: 'timestamp', name: 'window_started_at', nullable: true })
  windowStartedAt?: Date | null;

  @Column({ type: 'timestamp', name: 'last_event_at', nullable: true })
  lastEventAt?: Date | null;
}
