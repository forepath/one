import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Cost center ledger row: a net amount of income or expense on a cost center (null = unassigned). Amounts are signed
 * (credit notes, cancellations, outgoing allocations are negative) in the document currency.
 */
@Entity('billing_cost_center_bookings')
@Index('idx_billing_cost_center_bookings_tenant_date', ['tenantId', 'bookingDate'])
@Index('idx_billing_cost_center_bookings_center_date', ['costCenterId', 'bookingDate'])
@Index('idx_billing_cost_center_bookings_source', ['sourceType', 'sourceId'])
export class CostCenterBookingEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', nullable: true, name: 'cost_center_id' })
  costCenterId?: string | null;

  @Column({ type: 'date', name: 'booking_date' })
  bookingDate!: string;

  /** `income` | `expense`. */
  @Column({ type: 'varchar', length: 8, name: 'direction' })
  direction!: string;

  @Column({ type: 'decimal', precision: 14, scale: 2, name: 'amount' })
  amount!: string;

  /** Always the functional currency (`amount` is converted). */
  @Column({ type: 'varchar', length: 3, name: 'currency', default: 'EUR' })
  currency!: string;

  /** Amount in the document currency (foreign-currency documents only). */
  @Column({ type: 'decimal', precision: 14, scale: 2, nullable: true, name: 'original_amount' })
  originalAmount?: string | null;

  @Column({ type: 'varchar', length: 10, nullable: true, name: 'original_currency' })
  originalCurrency?: string | null;

  /** Units of the document currency per 1 functional currency (ECB convention). */
  @Column({ type: 'decimal', precision: 18, scale: 8, nullable: true, name: 'fx_rate' })
  fxRate?: string | null;

  @Column({ type: 'date', nullable: true, name: 'fx_rate_date' })
  fxRateDate?: string | null;

  @Column({ type: 'varchar', length: 32, name: 'source_type' })
  sourceType!: string;

  @Column({ type: 'varchar', length: 64, name: 'source_id' })
  sourceId!: string;

  @Column({ type: 'varchar', length: 64, nullable: true, name: 'source_line_id' })
  sourceLineId?: string | null;

  @Column({ type: 'varchar', length: 32, name: 'source_event' })
  sourceEvent!: string;

  /** How the cost center was determined (defaults chain step). */
  @Column({ type: 'varchar', length: 24, name: 'origin' })
  origin!: string;

  @Column({ type: 'varchar', length: 64, nullable: true, name: 'document_number' })
  documentNumber?: string | null;

  @Column({ type: 'varchar', length: 255, name: 'description', default: '' })
  description!: string;

  /** `customer` | `supplier`. */
  @Column({ type: 'varchar', length: 16, nullable: true, name: 'counterparty_type' })
  counterpartyType?: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'counterparty_id' })
  counterpartyId?: string | null;

  /** Manual reallocation / allocation run: rows booked together (reversal unit). */
  @Index('idx_billing_cost_center_bookings_group')
  @Column({ type: 'uuid', nullable: true, name: 'group_id' })
  groupId?: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'allocation_run_id' })
  allocationRunId?: string | null;

  /** Counter-booking of this group id (manual reversal). */
  @Column({ type: 'uuid', nullable: true, name: 'reversal_of_group_id' })
  reversalOfGroupId?: string | null;

  @Column({ type: 'boolean', name: 'reversed', default: false })
  reversed!: boolean;

  @Column({ type: 'uuid', nullable: true, name: 'created_by_user_id' })
  createdByUserId?: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
