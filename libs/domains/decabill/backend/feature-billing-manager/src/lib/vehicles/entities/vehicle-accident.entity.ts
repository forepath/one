import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** Other party involved in an accident (European Accident Statement, sections 6 to 9). */
export interface VehicleAccidentParty {
  name?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  licensePlate?: string | null;
  vehicle?: string | null;
  insurer?: string | null;
  policyNumber?: string | null;
  greenCardNumber?: string | null;
  damage?: string | null;
}

export interface VehicleAccidentWitness {
  name?: string | null;
  address?: string | null;
  phone?: string | null;
}

/** Accident record (`ACC-{year}-{nnnnn}`) with parties, police, insurance claim and costs. */
@Entity('billing_vehicle_accidents')
export class VehicleAccidentEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'vehicle_id' })
  vehicleId!: string;

  @Column({ type: 'varchar', length: 32, name: 'accident_number' })
  accidentNumber!: string;

  @Column({ type: 'varchar', length: 64, name: 'number_scope' })
  numberScope!: string;

  @Column({ type: 'timestamptz', name: 'occurred_at' })
  occurredAt!: Date;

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

  @Column({ type: 'uuid', name: 'trip_id', nullable: true })
  tripId!: string | null;

  @Column({ type: 'varchar', length: 16, default: 'reported' })
  status!: string;

  @Column({ type: 'varchar', length: 16, default: 'unknown' })
  fault!: string;

  @Column({ type: 'text' })
  description!: string;

  @Column({ type: 'text', nullable: true })
  circumstances!: string | null;

  /** Weather, light and road conditions. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  conditions!: string | null;

  @Column({ type: 'int', name: 'odometer_km', nullable: true })
  odometerKm!: number | null;

  @Column({ type: 'boolean', default: false })
  injuries!: boolean;

  @Column({ type: 'text', name: 'injuries_description', nullable: true })
  injuriesDescription!: string | null;

  @Column({ type: 'boolean', name: 'police_involved', default: false })
  policeInvolved!: boolean;

  @Column({ type: 'varchar', length: 64, name: 'police_report_number', nullable: true })
  policeReportNumber!: string | null;

  @Column({ type: 'varchar', length: 255, name: 'police_station', nullable: true })
  policeStation!: string | null;

  @Column({ type: 'boolean', name: 'vehicle_drivable', default: true })
  vehicleDrivable!: boolean;

  @Column({ type: 'jsonb', name: 'other_parties', default: () => `'[]'` })
  otherParties!: VehicleAccidentParty[];

  @Column({ type: 'jsonb', default: () => `'[]'` })
  witnesses!: VehicleAccidentWitness[];

  @Column({ type: 'text', name: 'damage_description', nullable: true })
  damageDescription!: string | null;

  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'estimated_damage', nullable: true })
  estimatedDamage!: string | null;

  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'repair_cost', nullable: true })
  repairCost!: string | null;

  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'insurance_reimbursement', nullable: true })
  insuranceReimbursement!: string | null;

  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true })
  deductible!: string | null;

  @Column({ type: 'varchar', length: 10, default: 'EUR' })
  currency!: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  insurer!: string | null;

  @Column({ type: 'varchar', length: 64, name: 'insurance_claim_number', nullable: true })
  insuranceClaimNumber!: string | null;

  @Column({ type: 'timestamptz', name: 'closed_at', nullable: true })
  closedAt!: Date | null;

  @Column({ type: 'text', nullable: true })
  notes!: string | null;

  @Column({ type: 'uuid', name: 'created_by_user_id', nullable: true })
  createdByUserId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
