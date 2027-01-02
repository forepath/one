import type { AlertCondition, AlertSeverity } from '@forepath/decabill/backend/util-contributor-host';
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import type { AlertRuleOrigin, AlertRuleState } from '../constants/alert-manager.constants';

/**
 * Rule on one service with its current state. Predefined rules are copies of the module's declaration (refreshed on
 * every check), rules of presets copies of the preset's rule; both can only be switched on or off on the service.
 */
@Entity('billing_alert_rules')
@Index('uq_billing_alert_rules_origin', ['subscriptionItemId', 'origin', 'originKey'], {
  unique: true,
  where: '"origin_key" IS NOT NULL',
})
@Index('ix_billing_alert_rules_item', ['tenantId', 'subscriptionItemId'])
@Index('ix_billing_alert_rules_user', ['tenantId', 'userId'])
export class AlertRuleEntity {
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

  @Column({ type: 'varchar', length: 16, name: 'origin' })
  origin!: AlertRuleOrigin;

  /** `<addon|provider>:<module key>:<rule key>` or `<preset id>:<rule id>`; null for own rules. */
  @Column({ type: 'varchar', length: 200, name: 'origin_key', nullable: true })
  originKey!: string | null;

  @Column({ type: 'varchar', length: 100, name: 'name' })
  name!: string;

  /** German name of predefined rules (`name` is English). */
  @Column({ type: 'varchar', length: 100, name: 'name_de', nullable: true })
  nameDe!: string | null;

  @Column({ type: 'varchar', length: 16, name: 'severity' })
  severity!: AlertSeverity;

  @Column({ type: 'jsonb', name: 'condition' })
  condition!: AlertCondition;

  @Column({ type: 'jsonb', name: 'channel_ids', nullable: true })
  channelIds!: string[] | null;

  @Column({ type: 'integer', name: 'reminder_minutes', nullable: true })
  reminderMinutes!: number | null;

  @Column({ type: 'boolean', name: 'enabled', default: true })
  enabled!: boolean;

  /** Switched on or off on this service, different from the preset or the declaration. */
  @Column({ type: 'boolean', name: 'enabled_override', default: false })
  enabledOverride!: boolean;

  @Column({ type: 'timestamptz', name: 'muted_until', nullable: true })
  mutedUntil!: Date | null;

  @Column({ type: 'varchar', length: 16, name: 'state', default: 'ok' })
  state!: AlertRuleState;

  @Column({ type: 'timestamptz', name: 'pending_since', nullable: true })
  pendingSince!: Date | null;

  @Column({ type: 'uuid', name: 'incident_id', nullable: true })
  incidentId!: string | null;

  @Column({ type: 'double precision', name: 'last_value', nullable: true })
  lastValue!: number | null;

  /** Unit of the last value (chart, dataset or meter). */
  @Column({ type: 'varchar', length: 32, name: 'unit', nullable: true })
  unit!: string | null;

  @Column({ type: 'timestamptz', name: 'last_evaluated_at', nullable: true })
  lastEvaluatedAt!: Date | null;

  /** Last request to a source that did not answer, and how many in a row (they are repeated less and less often). */
  @Column({ type: 'timestamptz', name: 'source_failed_at', nullable: true })
  sourceFailedAt!: Date | null;

  @Column({ type: 'integer', name: 'source_failures', default: 0 })
  sourceFailures!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
