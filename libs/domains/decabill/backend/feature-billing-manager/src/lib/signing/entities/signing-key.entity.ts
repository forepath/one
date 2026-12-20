import { createAes256GcmTransformer } from '@forepath/shared/backend';
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import { SigningKeyKind, SigningKeyOwnerType } from '../constants/signing.constants';

/**
 * Key of the tenant's document signing PKI (ECDSA P-256): the tenant root certificate, the platform seal key, and one
 * key per signing party (account or external signer). The private key is encrypted at rest and never leaves the
 * service; the certificate is public. Exactly one active key per owner (`retired_at` null); retired keys stay for
 * the verification of documents signed with them.
 */
@Entity('billing_signing_keys')
@Index('idx_billing_signing_keys_owner', ['tenantId', 'kind', 'ownerType', 'ownerId', 'retiredAt'])
@Index('idx_billing_signing_keys_fingerprint', ['fingerprint'])
export class SigningKeyEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 24, name: 'kind' })
  kind!: SigningKeyKind;

  @Column({ type: 'varchar', length: 24, name: 'owner_type' })
  ownerType!: SigningKeyOwnerType;

  /** Account id or external signer id (signer keys); null for tenant keys. */
  @Column({ type: 'uuid', nullable: true, name: 'owner_id' })
  ownerId?: string | null;

  @Column({ type: 'varchar', length: 24, name: 'algorithm' })
  algorithm!: string;

  /** SPKI DER, base64. */
  @Column({ type: 'text', name: 'public_key' })
  publicKey!: string;

  /** PKCS#8 DER, base64, AES-256-GCM encrypted at rest. */
  @Column({ type: 'text', name: 'private_key', transformer: createAes256GcmTransformer() })
  privateKey!: string;

  @Column({ type: 'text', name: 'certificate' })
  certificatePem!: string;

  @Column({ type: 'varchar', length: 64, name: 'certificate_serial' })
  certificateSerial!: string;

  /** `sha256:<hex>` of the certificate DER. */
  @Column({ type: 'varchar', length: 80, name: 'fingerprint' })
  fingerprint!: string;

  /** Subject common name at issue (signer name, tenant name). */
  @Column({ type: 'varchar', length: 255, name: 'subject_name' })
  subjectName!: string;

  @Column({ type: 'timestamptz', name: 'not_before' })
  notBefore!: Date;

  @Column({ type: 'timestamptz', name: 'not_after' })
  notAfter!: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz', nullable: true, name: 'retired_at' })
  retiredAt?: Date | null;
}
