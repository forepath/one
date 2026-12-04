import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** Recurring due date of a vehicle (inspection, service, tyres …) by date and / or odometer. */
@Entity('billing_vehicle_maintenance_items')
export class VehicleMaintenanceItemEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'vehicle_id' })
  vehicleId!: string;

  @Column({ type: 'varchar', length: 32 })
  kind!: string;

  @Column({ type: 'varchar', length: 255 })
  title!: string;

  @Column({ type: 'int', name: 'interval_months', nullable: true })
  intervalMonths!: number | null;

  @Column({ type: 'int', name: 'interval_km', nullable: true })
  intervalKm!: number | null;

  @Column({ type: 'date', name: 'next_due_on', nullable: true })
  nextDueOn!: string | null;

  @Column({ type: 'int', name: 'next_due_km', nullable: true })
  nextDueKm!: number | null;

  @Column({ type: 'int', name: 'lead_days', default: 30 })
  leadDays!: number;

  @Column({ type: 'int', name: 'lead_km', default: 1000 })
  leadKm!: number;

  @Column({ type: 'date', name: 'last_done_on', nullable: true })
  lastDoneOn!: string | null;

  @Column({ type: 'int', name: 'last_done_km', nullable: true })
  lastDoneKm!: number | null;

  @Column({ type: 'boolean', default: true })
  active!: boolean;

  @Column({ type: 'timestamptz', name: 'notified_due_at', nullable: true })
  notifiedDueAt!: Date | null;

  @Column({ type: 'timestamptz', name: 'notified_overdue_at', nullable: true })
  notifiedOverdueAt!: Date | null;

  @Column({ type: 'text', nullable: true })
  notes!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
