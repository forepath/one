import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import type { AlertDeliveryError, AlertDeliveryStatus, AlertMessageKind } from '../types/alert-manager.types';

/** One message to one channel. */
@Entity('billing_alert_deliveries')
@Index('ix_billing_alert_deliveries_channel', ['tenantId', 'channelId', 'createdAt'])
export class AlertDeliveryEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'channel_id' })
  channelId!: string;

  @Column({ type: 'uuid', name: 'incident_id', nullable: true })
  incidentId!: string | null;

  @Column({ type: 'varchar', length: 16, name: 'kind' })
  kind!: AlertMessageKind;

  @Column({ type: 'varchar', length: 16, name: 'status', default: 'queued' })
  status!: AlertDeliveryStatus;

  @Column({ type: 'integer', name: 'attempts', default: 0 })
  attempts!: number;

  @Column({ type: 'integer', name: 'http_status', nullable: true })
  httpStatus!: number | null;

  @Column({ type: 'varchar', length: 32, name: 'error', nullable: true })
  error!: AlertDeliveryError | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz', name: 'finished_at', nullable: true })
  finishedAt!: Date | null;
}
