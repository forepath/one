import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import type {
  InterconnectPolicyAction,
  InterconnectPolicyEndpointKind,
  InterconnectPolicyProtocol,
} from '../constants/interconnect.constants';

/** Ordered traffic policy rule of a network (first match wins, then the network's default policy). */
@Entity('billing_interconnect_policy_rules')
@Index('idx_billing_interconnect_policy_rules_network', ['networkId', 'position'])
export class InterconnectPolicyRuleEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'network_id' })
  networkId!: string;

  @Column({ type: 'integer', name: 'position' })
  position!: number;

  @Column({ type: 'varchar', length: 8, name: 'action' })
  action!: InterconnectPolicyAction;

  @Column({ type: 'varchar', length: 8, name: 'protocol', default: 'any' })
  protocol!: InterconnectPolicyProtocol;

  @Column({ type: 'integer', name: 'port_from', nullable: true })
  portFrom!: number | null;

  @Column({ type: 'integer', name: 'port_to', nullable: true })
  portTo!: number | null;

  @Column({ type: 'varchar', length: 8, name: 'source_kind', default: 'any' })
  sourceKind!: InterconnectPolicyEndpointKind;

  /** Member id, subnet id or CIDR (by kind); null for `any`. */
  @Column({ type: 'varchar', length: 64, name: 'source_ref', nullable: true })
  sourceRef!: string | null;

  @Column({ type: 'varchar', length: 8, name: 'destination_kind', default: 'any' })
  destinationKind!: InterconnectPolicyEndpointKind;

  @Column({ type: 'varchar', length: 64, name: 'destination_ref', nullable: true })
  destinationRef!: string | null;

  @Column({ type: 'varchar', length: 64, name: 'comment', default: '' })
  comment!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
