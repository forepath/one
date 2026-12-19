import { createJsonAes256GcmTransformer } from '@forepath/shared/backend';
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import { CustomerReferenceKind } from '../constants/customer-reference.constants';
import type { NotificationRoute } from '../constants/notification-routing.constants';

/**
 * Registry entry of a customer reference (purchase order, contract, project or buyer reference). Entries are created
 * explicitly (customer / admin) or implicitly whenever a document carries a new reference (get-or-create by kind and
 * value, case-insensitive), so earlier references can be reused and their documents (signed PO, ...) archived once.
 * Documents keep their own snapshot of the value; the registry never rewrites them.
 */
@Entity('billing_customer_references')
@Index('IDX_billing_customer_references_user', ['tenantId', 'userId'])
export class CustomerReferenceEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  /** The customer (user) the reference belongs to. */
  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', length: 16, name: 'kind' })
  kind!: CustomerReferenceKind;

  @Column({ type: 'varchar', length: 64, name: 'value' })
  value!: string;

  /** Date of the customer's document (e.g. the purchase order date). */
  @Column({ type: 'date', nullable: true, name: 'issued_on' })
  issuedOn?: string | null;

  /** Last day the reference applies (framework orders / contracts); informational. */
  @Column({ type: 'date', nullable: true, name: 'valid_until' })
  validUntil?: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'label' })
  label?: string | null;

  /**
   * Notification route of invoice based emails (invoices, credit notes, payments, dunning notices) of documents that
   * carry this reference; wins over the profile routing. Encrypted at rest via AES-256-GCM.
   */
  @Column({
    type: 'text',
    name: 'notification_route',
    nullable: true,
    transformer: createJsonAes256GcmTransformer(),
  })
  notificationRoute?: NotificationRoute | null;

  @Column({ type: 'uuid', nullable: true, name: 'created_by_user_id' })
  createdByUserId?: string | null;

  /** Recorded by an admin / manager (not by the customer). */
  @Column({ type: 'boolean', default: false, name: 'created_by_admin' })
  createdByAdmin!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
