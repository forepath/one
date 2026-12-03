import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** Idempotency marker: a document event was taken into the cost center ledger (also when it produced no rows). */
@Entity('billing_cost_center_source_states')
@Index('uq_billing_cost_center_source_states_key', ['sourceType', 'sourceId', 'sourceEvent'], { unique: true })
@Index('idx_billing_cost_center_source_states_tenant_date', ['tenantId', 'bookingDate'])
export class CostCenterSourceStateEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 32, name: 'source_type' })
  sourceType!: string;

  @Column({ type: 'varchar', length: 64, name: 'source_id' })
  sourceId!: string;

  @Column({ type: 'varchar', length: 32, name: 'source_event' })
  sourceEvent!: string;

  @Column({ type: 'date', name: 'booking_date' })
  bookingDate!: string;

  @Column({ type: 'timestamptz', name: 'processed_at', default: () => 'CURRENT_TIMESTAMP' })
  processedAt!: Date;
}
