import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { USER_AUTH_FAILURE_THRESHOLD } from '@forepath/identity/backend';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/** Sign-in factors whose counters are consecutive failures (the email factors count sends, not failures). */
const FAILURE_FACTORS = ['password', 'second_factor'] as const;

/** Security state of the account behind a customer or employee profile (no secrets, no tokens). */
export interface AccountSecuritySummary {
  userId: string;
  email: string;
  role: string;
  createdAt: Date;
  emailConfirmedAt: Date | null;
  lockedAt: Date | null;
  externalProvider: string | null;
  totpEnabled: boolean;
  emailTwoFactorEnabled: boolean;
  webauthnCredentialCount: number;
  twoFactorEnabled: boolean;
  activeSessionCount: number;
  lastActivityAt: Date | null;
  /** Highest consecutive failure counter of the password / second-factor checks. */
  failedSignInCount: number;
  failedSignInThreshold: number;
  signInBlockedUntil: Date | null;
}

const toDate = (value: unknown): Date | null => (value == null ? null : new Date(value as string));

/** Read-only view on identity tables for Decabill admin surfaces (current tenant only). */
@Injectable()
export class AccountSecurityRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async countUnusedBackupCodes(userId: string): Promise<number> {
    const rows: Array<{ count: string }> = await this.dataSource.query(
      `SELECT COUNT(*) AS count
         FROM user_backup_codes c
         JOIN users u ON u.id = c.user_id AND u.tenant_id = $2
        WHERE c.user_id = $1 AND c.used_at IS NULL`,
      [userId, getRequiredTenantId()],
    );

    return Number(rows?.[0]?.count ?? 0);
  }

  async findByUserId(userId: string): Promise<AccountSecuritySummary | null> {
    const tenantId = getRequiredTenantId();
    const users: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT id, email, role, created_at, email_confirmed_at, locked_at, external_provider,
              totp_enabled_at, email_2fa_enabled_at
         FROM users
        WHERE id = $1 AND tenant_id = $2`,
      [userId, tenantId],
    );
    const user = users?.[0];

    if (!user) {
      return null;
    }

    const [webauthn, sessions, attempts] = await Promise.all([
      this.dataSource.query(`SELECT COUNT(*) AS count FROM user_webauthn_credentials WHERE user_id = $1`, [userId]),
      this.dataSource.query(
        `SELECT
           COUNT(*) FILTER (
             WHERE revoked_at IS NULL AND idle_expires_at > now() AND absolute_expires_at > now()
           ) AS active,
           MAX(last_used_at) AS last_used_at
         FROM identity_refresh_sessions
         WHERE user_id = $1`,
        [userId],
      ),
      this.dataSource.query(
        `SELECT COALESCE(MAX(failure_count), 0) AS failures, MAX(locked_until) FILTER (WHERE locked_until > now()) AS locked_until
           FROM user_auth_attempts
          WHERE user_id = $1 AND factor = ANY($2::text[])`,
        [userId, [...FAILURE_FACTORS]],
      ),
    ]);
    const webauthnCredentialCount = Number(webauthn?.[0]?.count ?? 0);
    const totpEnabled = user['totp_enabled_at'] != null;
    const emailTwoFactorEnabled = user['email_2fa_enabled_at'] != null;

    return {
      userId: String(user['id']),
      email: String(user['email']),
      role: String(user['role']),
      createdAt: new Date(user['created_at'] as string),
      emailConfirmedAt: toDate(user['email_confirmed_at']),
      lockedAt: toDate(user['locked_at']),
      externalProvider: (user['external_provider'] as string | null) ?? null,
      totpEnabled,
      emailTwoFactorEnabled,
      webauthnCredentialCount,
      twoFactorEnabled: totpEnabled || emailTwoFactorEnabled || webauthnCredentialCount > 0,
      activeSessionCount: Number(sessions?.[0]?.active ?? 0),
      lastActivityAt: toDate(sessions?.[0]?.last_used_at),
      failedSignInCount: Number(attempts?.[0]?.failures ?? 0),
      failedSignInThreshold: USER_AUTH_FAILURE_THRESHOLD,
      signInBlockedUntil: toDate(attempts?.[0]?.locked_until),
    };
  }
}
