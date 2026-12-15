import type { HostMetricsSnapshot } from '@forepath/decabill/shared/util-node-agent-protocol';
import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** Host metrics reported by a node agent (Monitoring source "Node agent"); deleted after the retention. */
@Entity('billing_node_agent_metric_samples')
@Index('idx_billing_node_agent_metric_samples_item_time', ['subscriptionItemId', 'collectedAt'])
export class NodeAgentMetricSampleEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'subscription_item_id' })
  subscriptionItemId!: string;

  @Column({ type: 'uuid', name: 'node_agent_id' })
  nodeAgentId!: string;

  @Column({ type: 'timestamptz', name: 'collected_at' })
  collectedAt!: Date;

  @Column({ type: 'jsonb', name: 'metrics' })
  metrics!: HostMetricsSnapshot;
}
