import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import type { AlertHostSample } from '../types/alert-host-sample.types';

/** Server metrics collected by the add-on where no node agent reports them. */
@Entity('billing_alert_host_samples')
@Index('ix_billing_alert_host_samples_item', ['tenantId', 'subscriptionItemId', 'collectedAt'])
export class AlertHostSampleEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'subscription_item_id' })
  subscriptionItemId!: string;

  @Column({ type: 'timestamptz', name: 'collected_at' })
  collectedAt!: Date;

  @Column({ type: 'jsonb', name: 'metrics' })
  metrics!: AlertHostSample;
}
