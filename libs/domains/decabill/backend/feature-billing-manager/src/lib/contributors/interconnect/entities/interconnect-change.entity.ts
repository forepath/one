import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import type { InterconnectChangeStatus } from '../constants/interconnect.constants';

/** History of Interconnect changes (network edits and host changes through the Network Manager pipeline). */
@Entity('billing_interconnect_changes')
@Index('idx_billing_interconnect_changes_network', ['networkId', 'createdAt'])
@Index('idx_billing_interconnect_changes_member', ['memberId', 'createdAt'])
export class InterconnectChangeEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'network_id', nullable: true })
  networkId!: string | null;

  @Column({ type: 'uuid', name: 'member_id', nullable: true })
  memberId!: string | null;

  /** e.g. `member.join`, `member.leave`, `link.rebuild`, `policy.replace`. */
  @Column({ type: 'varchar', length: 48, name: 'kind' })
  kind!: string;

  @Column({ type: 'varchar', length: 16, name: 'status' })
  status!: InterconnectChangeStatus;

  /** Short, non-secret description (ids, prefixes, ports). Never keys. */
  @Column({ type: 'jsonb', name: 'details', default: () => "'{}'" })
  details!: Record<string, unknown>;

  /** Change of the Network Manager pipeline that carried the host work. */
  @Column({ type: 'uuid', name: 'nm_change_id', nullable: true })
  nmChangeId!: string | null;

  @Column({ type: 'uuid', name: 'actor_user_id', nullable: true })
  actorUserId!: string | null;

  @Column({ type: 'boolean', name: 'as_admin', default: false })
  asAdmin!: boolean;

  @Column({ type: 'varchar', length: 300, name: 'error', nullable: true })
  error!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
