import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** How the user authenticated when the session started (`pwd` password login, `saml` SAML sign-in). */
export type IdentityRefreshSessionAmr = 'pwd' | 'saml';

/** Why a refresh session ended early (`expired` sessions are only marked when they are presented). */
export type IdentityRefreshSessionRevokedReason =
  | 'logout'
  | 'logout_all'
  | 'reuse'
  | 'password_changed'
  | 'password_reset'
  | 'second_factor_changed'
  | 'account_locked'
  | 'admin_revoked'
  | 'account_invalid'
  | 'expired';

/**
 * One interactive console session (password or SAML sign-in) of the `users` / `saml` authentication methods.
 *
 * The row id is the session (family) id: short-lived access JWTs carry it as `sid`, so revoking the row ends them.
 * The refresh token rotates on every use; only SHA-256 hashes of the current and the previous token are stored.
 * Presenting an older token (or the previous one after the grace window) is treated as theft and revokes the row.
 */
@Entity('identity_refresh_sessions')
export class IdentityRefreshSessionEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Index('IDX_identity_refresh_sessions_user_id')
  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  /** SHA-256 (hex) of the current refresh token. */
  @Index('UQ_identity_refresh_sessions_token_hash', { unique: true })
  @Column({ type: 'varchar', length: 64, name: 'token_hash' })
  tokenHash!: string;

  /** SHA-256 (hex) of the token rotated away last (accepted once more within the grace window). */
  @Index('IDX_identity_refresh_sessions_previous_token_hash')
  @Column({ type: 'varchar', length: 64, name: 'previous_token_hash', nullable: true })
  previousTokenHash?: string | null;

  @Column({ type: 'timestamp', name: 'rotated_at', nullable: true })
  rotatedAt?: Date | null;

  @Column({ type: 'varchar', length: 16, name: 'amr' })
  amr!: IdentityRefreshSessionAmr;

  /** `users.token_version` when the session started; a later bump ends the session. */
  @Column({ type: 'int', name: 'token_version', default: 0 })
  tokenVersion!: number;

  @Column({ type: 'timestamp', name: 'last_used_at' })
  lastUsedAt!: Date;

  /** Sliding expiry (`SESSION_IDLE_TTL`), capped by {@link absoluteExpiresAt}. */
  @Column({ type: 'timestamp', name: 'idle_expires_at' })
  idleExpiresAt!: Date;

  /** Hard expiry (`SESSION_ABSOLUTE_TTL`) from the sign-in; never extended. */
  @Column({ type: 'timestamp', name: 'absolute_expires_at' })
  absoluteExpiresAt!: Date;

  @Column({ type: 'timestamp', name: 'revoked_at', nullable: true })
  revokedAt?: Date | null;

  @Column({ type: 'varchar', length: 32, name: 'revoked_reason', nullable: true })
  revokedReason?: IdentityRefreshSessionRevokedReason | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
