import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** Ports an add-on uses between the servers that take part in the use. */
export interface InterconnectNetworkUsePort {
  protocol: 'tcp' | 'udp';
  portFrom: number;
  portTo: number;
}

/**
 * Something another add-on runs on a network (e.g. a Docker swarm). While it exists the network cannot be deleted and
 * its members cannot leave; the ports are open between those members whatever the policy says, and closed for everybody
 * else in the network.
 */
@Entity('billing_interconnect_network_uses')
@Index('idx_billing_interconnect_network_uses_network', ['networkId'])
@Index('uq_billing_interconnect_network_uses_ref', ['tenantId', 'moduleKey', 'ref'], { unique: true })
export class InterconnectNetworkUseEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'network_id' })
  networkId!: string;

  @Column({ type: 'varchar', length: 64, name: 'module_key' })
  moduleKey!: string;

  /** Reference of the add-on (e.g. the swarm id). */
  @Column({ type: 'varchar', length: 128, name: 'ref' })
  ref!: string;

  /** Shown to customers (e.g. `Swarm production`). */
  @Column({ type: 'varchar', length: 128, name: 'label' })
  label!: string;

  @Column({ type: 'jsonb', name: 'member_ids', default: () => "'[]'" })
  memberIds!: string[];

  @Column({ type: 'jsonb', name: 'ports', default: () => "'[]'" })
  ports!: InterconnectNetworkUsePort[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
