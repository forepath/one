import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import type { DomainOperationKind, DomainOperationStatus } from '../constants/domain-manager.constants';

/** A call to a registrar that costs money or cannot be undone. Written before it is sent. */
@Entity('billing_domain_operations')
@Index('uq_billing_domain_operations_key', ['domainId', 'dedupeKey'], { unique: true })
@Index('ix_billing_domain_operations_tenant', ['tenantId', 'createdAt'])
export class DomainOperationEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'domain_id' })
  domainId!: string;

  @Column({ type: 'varchar', length: 16, name: 'kind' })
  kind!: DomainOperationKind;

  /** One paid result, e.g. `renew:2027-05-01`: the same key is never sent twice. */
  @Column({ type: 'varchar', length: 64, name: 'dedupe_key' })
  dedupeKey!: string;

  @Column({ type: 'varchar', length: 16, name: 'status' })
  status!: DomainOperationStatus;

  @Column({ type: 'varchar', length: 40, name: 'error_code', nullable: true })
  errorCode!: string | null;

  /** Who started it; null: Decabill. */
  @Column({ type: 'uuid', name: 'actor_user_id', nullable: true })
  actorUserId!: string | null;

  /** How often it was sent. */
  @Column({ type: 'integer', name: 'attempts', default: 1 })
  attempts!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
