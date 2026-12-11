import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export interface VehicleTripWaypoint {
  address?: string | null;
  lat?: number | null;
  lon?: number | null;
}

/**
 * Logbook entry (Fahrtenbuch). `sequence` numbers the trips of a vehicle without gaps; entries are never deleted
 * (voided instead). Until `editable_until` an entry may be edited (each edit is recorded as a revision); afterwards
 * only documented corrections with a reason are possible.
 */
@Entity('billing_vehicle_trips')
export class VehicleTripEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'vehicle_id' })
  vehicleId!: string;

  @Column({ type: 'int' })
  sequence!: number;

  @Column({ type: 'varchar', length: 16, name: 'trip_type' })
  tripType!: string;

  @Column({ type: 'varchar', length: 16, default: 'complete' })
  status!: string;

  @Column({ type: 'varchar', length: 16, default: 'manual' })
  source!: string;

  @Column({ type: 'uuid', name: 'driver_user_id', nullable: true })
  driverUserId!: string | null;

  @Column({ type: 'varchar', length: 255, name: 'driver_name', nullable: true })
  driverName!: string | null;

  @Column({ type: 'timestamptz', name: 'started_at' })
  startedAt!: Date;

  @Column({ type: 'timestamptz', name: 'ended_at' })
  endedAt!: Date;

  @Column({ type: 'int', name: 'start_odometer_km' })
  startOdometerKm!: number;

  @Column({ type: 'int', name: 'end_odometer_km' })
  endOdometerKm!: number;

  @Column({ type: 'varchar', length: 512, name: 'start_address', nullable: true })
  startAddress!: string | null;

  @Column({ type: 'decimal', precision: 9, scale: 6, name: 'start_lat', nullable: true })
  startLat!: string | null;

  @Column({ type: 'decimal', precision: 9, scale: 6, name: 'start_lon', nullable: true })
  startLon!: string | null;

  @Column({ type: 'varchar', length: 512, name: 'end_address', nullable: true })
  endAddress!: string | null;

  @Column({ type: 'decimal', precision: 9, scale: 6, name: 'end_lat', nullable: true })
  endLat!: string | null;

  @Column({ type: 'decimal', precision: 9, scale: 6, name: 'end_lon', nullable: true })
  endLon!: string | null;

  @Column({ type: 'jsonb', nullable: true })
  waypoints!: VehicleTripWaypoint[] | null;

  /** Route description (detours and their reason). */
  @Column({ type: 'text', nullable: true })
  route!: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true })
  purpose!: string | null;

  @Column({ type: 'varchar', length: 255, name: 'business_partner', nullable: true })
  businessPartner!: string | null;

  @Column({ type: 'text', nullable: true })
  notes!: string | null;

  @Column({ type: 'uuid', name: 'project_id', nullable: true })
  projectId!: string | null;

  @Column({ type: 'boolean', default: true })
  billable!: boolean;

  @Column({ type: 'uuid', name: 'invoice_id', nullable: true })
  invoiceId!: string | null;

  @Column({ type: 'timestamptz', name: 'billed_at', nullable: true })
  billedAt!: Date | null;

  @Column({ type: 'decimal', precision: 12, scale: 4, name: 'billed_km_rate_net', nullable: true })
  billedKmRateNet!: string | null;

  @Column({ type: 'decimal', precision: 12, scale: 4, name: 'billed_hour_rate_net', nullable: true })
  billedHourRateNet!: string | null;

  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'billed_amount_net', nullable: true })
  billedAmountNet!: string | null;

  /**
   * Internal hourly cost rate of the driver (employee profile), frozen when the trip was valued (tenant functional
   * currency `costCurrency`); null = not valued. Driving time of project trips counts as bound employee time.
   */
  @Column({ type: 'decimal', precision: 12, scale: 4, name: 'cost_rate_net', nullable: true })
  costRateNet!: string | null;

  @Column({ type: 'varchar', length: 3, name: 'cost_currency', nullable: true })
  costCurrency!: string | null;

  @Column({ type: 'int', name: 'track_distance_m', nullable: true })
  trackDistanceM!: number | null;

  @Column({ type: 'int', name: 'track_point_count', default: 0 })
  trackPointCount!: number;

  @Column({ type: 'int', default: 1 })
  revision!: number;

  @Column({ type: 'timestamptz', name: 'editable_until' })
  editableUntil!: Date;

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
