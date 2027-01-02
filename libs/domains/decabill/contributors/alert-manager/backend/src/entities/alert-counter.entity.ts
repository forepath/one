import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Counter of a limit that outlives the records it counts. The key holds no address, only a keyed hash of it. */
@Entity('billing_alert_counters')
export class AlertCounterEntity {
  @PrimaryColumn({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @PrimaryColumn({ type: 'varchar', length: 128, name: 'key' })
  key!: string;

  @Column({ type: 'integer', name: 'count' })
  count!: number;

  @Column({ type: 'timestamptz', name: 'expires_at' })
  expiresAt!: Date;
}
