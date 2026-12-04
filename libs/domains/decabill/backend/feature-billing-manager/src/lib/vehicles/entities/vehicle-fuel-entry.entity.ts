import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * Refuelling / charging (`FUE-{year}-{nnnnn}`). Immutable once recorded (void and record again); unless it is covered
 * by a supplier invoice it books an expense in the cost center ledger and, with accounting enabled, in the journal.
 */
@Entity('billing_vehicle_fuel_entries')
export class VehicleFuelEntryEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'vehicle_id' })
  vehicleId!: string;

  @Column({ type: 'varchar', length: 32, name: 'entry_number' })
  entryNumber!: string;

  @Column({ type: 'varchar', length: 64, name: 'number_scope' })
  numberScope!: string;

  @Column({ type: 'varchar', length: 16, default: 'fuel' })
  kind!: string;

  @Column({ type: 'varchar', length: 16, name: 'energy_type' })
  energyType!: string;

  @Column({ type: 'timestamptz', name: 'fueled_at' })
  fueledAt!: Date;

  @Column({ type: 'decimal', precision: 10, scale: 3 })
  quantity!: string;

  @Column({ type: 'varchar', length: 8 })
  unit!: string;

  @Column({ type: 'int', name: 'odometer_km', nullable: true })
  odometerKm!: number | null;

  @Column({ type: 'boolean', name: 'full_tank', default: true })
  fullTank!: boolean;

  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'amount_gross' })
  amountGross!: string;

  @Column({ type: 'decimal', precision: 5, scale: 2, name: 'vat_rate', default: 0 })
  vatRate!: string;

  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'amount_net' })
  amountNet!: string;

  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'vat_amount', default: 0 })
  vatAmount!: string;

  @Column({ type: 'varchar', length: 10, default: 'EUR' })
  currency!: string;

  @Column({ type: 'varchar', length: 24, name: 'payment_method', default: 'bank' })
  paymentMethod!: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  station!: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true })
  address!: string | null;

  @Column({ type: 'decimal', precision: 9, scale: 6, nullable: true })
  lat!: string | null;

  @Column({ type: 'decimal', precision: 9, scale: 6, nullable: true })
  lon!: string | null;

  @Column({ type: 'uuid', name: 'driver_user_id', nullable: true })
  driverUserId!: string | null;

  @Column({ type: 'varchar', length: 255, name: 'driver_name', nullable: true })
  driverName!: string | null;

  /** Explicit cost center (wins over the vehicle's default). */
  @Column({ type: 'uuid', name: 'cost_center_id', nullable: true })
  costCenterId!: string | null;

  /** Supplier invoice covering the entry (fuel card statement): then the entry books nothing itself. */
  @Column({ type: 'uuid', name: 'supplier_invoice_id', nullable: true })
  supplierInvoiceId!: string | null;

  @Column({ type: 'text', nullable: true })
  notes!: string | null;

  @Column({ type: 'timestamptz', name: 'voided_at', nullable: true })
  voidedAt!: Date | null;

  @Column({ type: 'varchar', length: 512, name: 'void_reason', nullable: true })
  voidReason!: string | null;

  @Column({ type: 'uuid', name: 'created_by_user_id', nullable: true })
  createdByUserId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
