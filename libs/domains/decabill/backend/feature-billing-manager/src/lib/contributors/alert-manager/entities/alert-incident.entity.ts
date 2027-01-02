import type { AlertSeverity } from '@forepath/decabill/backend/util-contributor-host';
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import type {
  AlertDeliveryError,
  AlertDeliveryStatus,
  AlertEndReason,
  AlertIncidentStatus,
  AlertMessageKind,
} from '../constants/alert-manager.constants';
import type { AlertHostSample } from '../utils/alert-host-script.utils';

/** One alert from firing to its end (the history). Names are copies: rules can be changed or deleted later. */
@Entity('billing_alert_incidents')
@Index('ix_billing_alert_incidents_user', ['tenantId', 'userId', 'startedAt'])
@Index('ix_billing_alert_incidents_item', ['tenantId', 'subscriptionItemId', 'startedAt'])
export class AlertIncidentEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @Column({ type: 'uuid', name: 'subscription_item_id' })
  subscriptionItemId!: string;

  @Column({ type: 'varchar', length: 255, name: 'service_name' })
  serviceName!: string;

  @Column({ type: 'uuid', name: 'rule_id', nullable: true })
  ruleId!: string | null;

  @Column({ type: 'varchar', length: 100, name: 'rule_name' })
  ruleName!: string;

  @Column({ type: 'varchar', length: 100, name: 'rule_name_de', nullable: true })
  ruleNameDe!: string | null;

  @Column({ type: 'varchar', length: 16, name: 'severity' })
  severity!: AlertSeverity;

  @Column({ type: 'varchar', length: 16, name: 'status', default: 'firing' })
  status!: AlertIncidentStatus;

  /** Null: fired without a value (missing data, or a notice of an add-on). */
  @Column({ type: 'double precision', name: 'value', nullable: true })
  value!: number | null;

  @Column({ type: 'double precision', name: 'threshold', nullable: true })
  threshold!: number | null;

  @Column({ type: 'varchar', length: 32, name: 'unit', nullable: true })
  unit!: string | null;

  @Column({ type: 'timestamptz', name: 'started_at' })
  startedAt!: Date;

  @Column({ type: 'timestamptz', name: 'resolved_at', nullable: true })
  resolvedAt!: Date | null;

  @Column({ type: 'varchar', length: 16, name: 'end_reason', nullable: true })
  endReason!: AlertEndReason | null;

  /** Last message to the channels; null while muted from the start. */
  @Column({ type: 'timestamptz', name: 'notified_at', nullable: true })
  notifiedAt!: Date | null;
}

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
