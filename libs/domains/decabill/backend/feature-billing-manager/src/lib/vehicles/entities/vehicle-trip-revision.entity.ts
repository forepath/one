import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** Append-only history of a logbook entry: the state before each change, who changed what and why. */
@Entity('billing_vehicle_trip_revisions')
export class VehicleTripRevisionEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'trip_id' })
  tripId!: string;

  /** Revision number of the snapshot (the trip's revision before the change). */
  @Column({ type: 'int' })
  revision!: number;

  @Column({ type: 'jsonb' })
  snapshot!: Record<string, unknown>;

  /** Comma-separated field names changed by this revision. */
  @Column({ type: 'text', name: 'changed_fields' })
  changedFields!: string;

  @Column({ type: 'varchar', length: 512, nullable: true })
  reason!: string | null;

  /** The change was made after the edit window closed (documented correction). */
  @Column({ type: 'boolean', name: 'after_lock', default: false })
  afterLock!: boolean;

  @Column({ type: 'uuid', name: 'changed_by_user_id', nullable: true })
  changedByUserId!: string | null;

  @Column({ type: 'timestamptz', name: 'changed_at', default: () => 'now()' })
  changedAt!: Date;
}
