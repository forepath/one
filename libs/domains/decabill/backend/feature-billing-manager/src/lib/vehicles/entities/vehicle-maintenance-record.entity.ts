import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** Performed maintenance / inspection (workshop visit). */
@Entity('billing_vehicle_maintenance_records')
export class VehicleMaintenanceRecordEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'vehicle_id' })
  vehicleId!: string;

  @Column({ type: 'uuid', name: 'item_id', nullable: true })
  itemId!: string | null;

  @Column({ type: 'varchar', length: 32 })
  kind!: string;

  @Column({ type: 'varchar', length: 255 })
  title!: string;

  @Column({ type: 'date', name: 'performed_on' })
  performedOn!: string;

  @Column({ type: 'int', name: 'odometer_km', nullable: true })
  odometerKm!: number | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  workshop!: string | null;

  /** e.g. `passed`, `minor_defects`, `major_defects`, `failed` for inspections. */
  @Column({ type: 'varchar', length: 32, nullable: true })
  result!: string | null;

  /** Informational: the cost books through the linked supplier invoice. */
  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'cost_net', nullable: true })
  costNet!: string | null;

  @Column({ type: 'varchar', length: 10, default: 'EUR' })
  currency!: string;

  @Column({ type: 'uuid', name: 'supplier_invoice_id', nullable: true })
  supplierInvoiceId!: string | null;

  @Column({ type: 'text', nullable: true })
  notes!: string | null;

  @Column({ type: 'uuid', name: 'created_by_user_id', nullable: true })
  createdByUserId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
