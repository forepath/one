import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** Driving licence check of a driver (the fleet holder's duty to verify the licence periodically). */
@Entity('billing_vehicle_licence_checks')
export class VehicleLicenceCheckEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'driver_user_id', nullable: true })
  driverUserId!: string | null;

  @Column({ type: 'varchar', length: 255, name: 'driver_name' })
  driverName!: string;

  /** `user:{id}` or `name:{normalized name}`: groups the checks of one driver. */
  @Column({ type: 'varchar', length: 300, name: 'driver_key' })
  driverKey!: string;

  @Column({ type: 'varchar', length: 64, name: 'licence_number', nullable: true })
  licenceNumber!: string | null;

  @Column({ type: 'varchar', length: 64, name: 'licence_classes', nullable: true })
  licenceClasses!: string | null;

  @Column({ type: 'varchar', length: 2, name: 'issuing_country', nullable: true })
  issuingCountry!: string | null;

  @Column({ type: 'date', name: 'licence_expires_on', nullable: true })
  licenceExpiresOn!: string | null;

  @Column({ type: 'date', name: 'checked_on' })
  checkedOn!: string;

  @Column({ type: 'varchar', length: 16, default: 'visual' })
  method!: string;

  @Column({ type: 'varchar', length: 16, default: 'valid' })
  result!: string;

  @Column({ type: 'date', name: 'next_check_due' })
  nextCheckDue!: string;

  @Column({ type: 'uuid', name: 'checked_by_user_id', nullable: true })
  checkedByUserId!: string | null;

  @Column({ type: 'timestamptz', name: 'notified_due_at', nullable: true })
  notifiedDueAt!: Date | null;

  @Column({ type: 'timestamptz', name: 'notified_overdue_at', nullable: true })
  notifiedOverdueAt!: Date | null;

  @Column({ type: 'text', nullable: true })
  notes!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
