import { createJsonAes256GcmTransformer } from '@forepath/shared/backend';
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import { CustomerCloudAccountStatus } from '../../cloud-accounts/constants/customer-cloud.constants';

/**
 * A customer's own account at a DNS provider (e.g. Cloudflare). Domains connected through it stay in the customer's
 * account and are only ever managed with these credentials (strict: never the operator's).
 */
@Entity('billing_customer_dns_accounts')
@Index('IDX_billing_customer_dns_accounts_user', ['tenantId', 'userId'])
export class CustomerDnsAccountEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', length: 100, name: 'name' })
  name!: string;

  /** Registered DNS provider type (e.g. `cloudflare`); must support accounts of customers. */
  @Column({ type: 'varchar', length: 64, name: 'provider_type' })
  providerType!: string;

  /** Values by credential field; write-only, never returned. Encrypted at rest via AES-256-GCM. */
  @Column({ type: 'text', name: 'credentials', transformer: createJsonAes256GcmTransformer() })
  credentials!: Record<string, string>;

  @Column({ type: 'varchar', length: 16, name: 'status', default: CustomerCloudAccountStatus.UNVERIFIED })
  status!: CustomerCloudAccountStatus;

  @Column({ type: 'timestamptz', nullable: true, name: 'last_verified_at' })
  lastVerifiedAt?: Date | null;

  /** Client-safe reason code of the last failed verification (`CustomerCloudVerificationError`). */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'last_verification_error' })
  lastVerificationError?: string | null;

  /** No further domains can be connected through inactive accounts; connected ones keep working. */
  @Column({ type: 'boolean', name: 'is_active', default: true })
  isActive!: boolean;

  /** Locked by staff (deactivated by them): only staff can lift it, the customer can neither activate nor delete it. */
  @Column({ type: 'timestamptz', nullable: true, name: 'locked_at' })
  lockedAt?: Date | null;

  @Column({ type: 'uuid', nullable: true, name: 'locked_by_user_id' })
  lockedByUserId?: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'created_by_user_id' })
  createdByUserId?: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
