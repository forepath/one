import { CustomerCloudAccountStatus } from '@forepath/decabill/backend/util-contributor-host';
import { createJsonAes256GcmTransformer } from '@forepath/shared/backend';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { ServiceTypeEntity } from '../../entities/service-type.entity';

/**
 * A customer's own cloud provider account (e.g. one Hetzner Cloud project). Services of plans that allow customer
 * cloud accounts are provisioned and operated with these credentials instead of the platform account; the account is
 * a further level above the service type's platform provider defaults (strict: never falls back to platform tokens).
 */
@Entity('billing_customer_cloud_accounts')
@Index('IDX_billing_customer_cloud_accounts_user', ['tenantId', 'userId'])
export class CustomerCloudAccountEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  /** The customer (user) owning the account. */
  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', length: 100, name: 'name' })
  name!: string;

  /** Provider id (e.g. `hetzner`); must support customer cloud accounts. */
  @Column({ type: 'varchar', length: 64, name: 'provider_id' })
  providerId!: string;

  /**
   * Provider credentials keyed by the provider's env field (e.g. `HETZNER_API_TOKEN`); write-only, never returned.
   * Encrypted at rest via AES-256-GCM.
   */
  @Column({ type: 'text', name: 'credentials', transformer: createJsonAes256GcmTransformer() })
  credentials!: Record<string, string>;

  @Column({ type: 'varchar', length: 16, name: 'status', default: CustomerCloudAccountStatus.UNVERIFIED })
  status!: CustomerCloudAccountStatus;

  @Column({ type: 'timestamptz', nullable: true, name: 'last_verified_at' })
  lastVerifiedAt?: Date | null;

  /** Client-safe reason code of the last failed verification (`CustomerCloudVerificationError`). */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'last_verification_error' })
  lastVerificationError?: string | null;

  /** Inactive accounts cannot be chosen for new orders; running services keep working. */
  @Column({ type: 'boolean', name: 'is_active', default: true })
  isActive!: boolean;

  /** Locked by staff (deactivated by them): only staff can lift it, the customer can neither activate nor delete it. */
  @Column({ type: 'timestamptz', nullable: true, name: 'locked_at' })
  lockedAt?: Date | null;

  @Column({ type: 'uuid', nullable: true, name: 'locked_by_user_id' })
  lockedByUserId?: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'created_by_user_id' })
  createdByUserId?: string | null;

  @OneToMany(() => CustomerCloudAccountServiceTypeEntity, (link) => link.account)
  serviceTypeLinks?: CustomerCloudAccountServiceTypeEntity[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

/** Service types a customer cloud account overrides (1..n; several accounts per service type are allowed). */
@Entity('billing_customer_cloud_account_service_types')
export class CustomerCloudAccountServiceTypeEntity {
  @Column({ type: 'uuid', name: 'account_id', primary: true })
  accountId!: string;

  @Column({ type: 'uuid', name: 'service_type_id', primary: true })
  serviceTypeId!: string;

  @ManyToOne(() => CustomerCloudAccountEntity, (account) => account.serviceTypeLinks, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'account_id' })
  account?: CustomerCloudAccountEntity;

  @ManyToOne(() => ServiceTypeEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'service_type_id' })
  serviceType?: ServiceTypeEntity;
}
