import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** Recorded position (GPX import or telematics). Never kept for private trips. */
@Entity('billing_vehicle_positions')
export class VehiclePositionEntity {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'vehicle_id' })
  vehicleId!: string;

  @Column({ type: 'uuid', name: 'trip_id', nullable: true })
  tripId!: string | null;

  @Column({ type: 'timestamptz', name: 'recorded_at' })
  recordedAt!: Date;

  @Column({ type: 'decimal', precision: 9, scale: 6 })
  lat!: string;

  @Column({ type: 'decimal', precision: 9, scale: 6 })
  lon!: string;

  @Column({ type: 'decimal', precision: 6, scale: 1, name: 'speed_kmh', nullable: true })
  speedKmh!: string | null;

  @Column({ type: 'int', nullable: true })
  heading!: number | null;

  @Column({ type: 'decimal', precision: 10, scale: 1, name: 'odometer_km', nullable: true })
  odometerKm!: string | null;

  @Column({ type: 'varchar', length: 16 })
  source!: string;

  @Column({ type: 'timestamptz', name: 'created_at', default: () => 'now()' })
  createdAt!: Date;
}
