import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** How an authenticator can be reached (WebAuthn `AuthenticatorTransport`), as reported at registration. */
export type WebAuthnTransport = 'ble' | 'cable' | 'hybrid' | 'internal' | 'nfc' | 'smart-card' | 'usb';

/** `singleDevice`: bound to one authenticator; `multiDevice`: a synced passkey. */
export type WebAuthnDeviceType = 'singleDevice' | 'multiDevice';

/**
 * A WebAuthn credential (security key, platform authenticator such as Windows Hello / Touch ID, or passkey)
 * registered as a login second factor. Public keys are not secret; nothing here can sign in on its own.
 */
@Entity('user_webauthn_credentials')
@Index('UQ_user_webauthn_credentials_credential_id', ['credentialId'], { unique: true })
export class UserWebAuthnCredentialEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Index('IDX_user_webauthn_credentials_user_id')
  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  /** Credential id (base64url) as the authenticator returns it. */
  @Column({ type: 'varchar', length: 1024, name: 'credential_id' })
  credentialId!: string;

  /** COSE public key. */
  @Column({ type: 'bytea', name: 'public_key' })
  publicKey!: Buffer;

  /** Signature counter of the last accepted assertion (0 for authenticators that do not count). */
  @Column({ type: 'bigint', name: 'sign_count', default: 0 })
  signCount!: string;

  @Column({ type: 'simple-json', name: 'transports', nullable: true })
  transports?: WebAuthnTransport[] | null;

  @Column({ type: 'varchar', length: 36, name: 'aaguid', nullable: true })
  aaguid?: string | null;

  @Column({ type: 'varchar', length: 16, name: 'device_type', default: 'singleDevice' })
  deviceType!: WebAuthnDeviceType;

  @Column({ type: 'boolean', name: 'backed_up', default: false })
  backedUp!: boolean;

  /** Name the user gave the credential (e.g. "Laptop Windows Hello"). */
  @Column({ type: 'varchar', length: 64, name: 'name' })
  name!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @Column({ type: 'timestamp', name: 'last_used_at', nullable: true })
  lastUsedAt?: Date | null;
}
