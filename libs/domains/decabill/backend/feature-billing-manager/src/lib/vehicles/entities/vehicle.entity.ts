import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** Vehicle master data of a tenant (VIN unique per tenant, internal `VEH-{nnnnnn}` number). */
@Entity('billing_vehicles')
export class VehicleEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 32, name: 'vehicle_number' })
  vehicleNumber!: string;

  @Column({ type: 'varchar', length: 64, name: 'number_scope' })
  numberScope!: string;

  @Column({ type: 'varchar', length: 20, name: 'license_plate' })
  licensePlate!: string;

  @Column({ type: 'varchar', length: 17, nullable: true })
  vin!: string | null;

  @Column({ type: 'varchar', length: 16, default: 'car' })
  type!: string;

  @Column({ type: 'varchar', length: 8, nullable: true })
  category!: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  make!: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  model!: string | null;

  @Column({ type: 'varchar', length: 128, nullable: true })
  variant!: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  color!: string | null;

  @Column({ type: 'int', name: 'model_year', nullable: true })
  modelYear!: number | null;

  @Column({ type: 'date', name: 'first_registration_on', nullable: true })
  firstRegistrationOn!: string | null;

  @Column({ type: 'varchar', length: 16, name: 'fuel_type', default: 'diesel' })
  fuelType!: string;

  @Column({ type: 'decimal', precision: 8, scale: 2, name: 'tank_capacity_l', nullable: true })
  tankCapacityL!: string | null;

  @Column({ type: 'decimal', precision: 8, scale: 2, name: 'battery_capacity_kwh', nullable: true })
  batteryCapacityKwh!: string | null;

  @Column({ type: 'int', nullable: true })
  seats!: number | null;

  @Column({ type: 'int', name: 'gross_weight_kg', nullable: true })
  grossWeightKg!: number | null;

  @Column({ type: 'int', name: 'co2_g_km', nullable: true })
  co2GKm!: number | null;

  /** Gross list price at first registration (German 1 % rule for private use). */
  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'list_price_gross', nullable: true })
  listPriceGross!: string | null;

  @Column({ type: 'varchar', length: 10, default: 'EUR' })
  currency!: string;

  @Column({ type: 'varchar', length: 16, default: 'owned' })
  ownership!: string;

  @Column({ type: 'date', name: 'acquired_on', nullable: true })
  acquiredOn!: string | null;

  @Column({ type: 'date', name: 'disposed_on', nullable: true })
  disposedOn!: string | null;

  @Column({ type: 'varchar', length: 16, default: 'active' })
  status!: string;

  @Column({ type: 'int', name: 'initial_odometer_km', default: 0 })
  initialOdometerKm!: number;

  /** Highest known odometer reading (logbook, fuel entries, telematics, maintenance). */
  @Column({ type: 'int', name: 'odometer_km', default: 0 })
  odometerKm!: number;

  @Column({ type: 'timestamptz', name: 'odometer_read_at', nullable: true })
  odometerReadAt!: Date | null;

  @Column({ type: 'uuid', name: 'default_driver_user_id', nullable: true })
  defaultDriverUserId!: string | null;

  @Column({ type: 'varchar', length: 255, name: 'default_driver_name', nullable: true })
  defaultDriverName!: string | null;

  /** Register entry of the vehicle in the accounting fixed assets (optional). */
  @Column({ type: 'uuid', name: 'fixed_asset_id', nullable: true })
  fixedAssetId!: string | null;

  /** Inventory warehouse holding the vehicle's stock (service van) (optional). */
  @Column({ type: 'uuid', name: 'inventory_warehouse_id', nullable: true })
  inventoryWarehouseId!: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  insurer!: string | null;

  @Column({ type: 'varchar', length: 64, name: 'insurance_policy_number', nullable: true })
  insurancePolicyNumber!: string | null;

  /** Expense account of fuel / charging entries (accounting); falls back to the tenant setting / vehicle costs role. */
  @Column({ type: 'varchar', length: 16, name: 'expense_account_number', nullable: true })
  expenseAccountNumber!: string | null;

  @Column({ type: 'text', nullable: true })
  notes!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
