import { Column, Entity, PrimaryColumn } from 'typeorm';

/**
 * Rollout of a preset to one customer: the order between customers, and the pause after a failure. Kept apart from the
 * assignments, so detaching and assigning a service again changes neither.
 */
@Entity('billing_network_manager_preset_rollouts')
export class NetworkManagerPresetRolloutEntity {
  @PrimaryColumn({ type: 'uuid', name: 'preset_id' })
  presetId!: string;

  @PrimaryColumn({ type: 'uuid', name: 'owner_user_id' })
  ownerUserId!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  /** Last time a server of the customer was tried. */
  @Column({ type: 'timestamptz', name: 'attempted_at', nullable: true })
  attemptedAt!: Date | null;

  /** Last failure; null again after the next success. */
  @Column({ type: 'timestamptz', name: 'failed_at', nullable: true })
  failedAt!: Date | null;
}
