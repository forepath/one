import { createAes256GcmTransformer } from '@forepath/shared/backend';
import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import { SubscriptionEntity } from './subscription.entity';

/** Wrong codes after which a public withdrawal request is invalidated (a new request sends a new code). */
export const PUBLIC_WITHDRAWAL_MAX_CODE_ATTEMPTS = 5;

@Entity('billing_public_withdrawal_requests')
export class PublicWithdrawalRequestEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  /** What is withdrawn: a subscription OR an article order (exactly one is set). */
  @Column({ type: 'uuid', nullable: true, name: 'subscription_id' })
  subscriptionId?: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'article_order_id' })
  articleOrderId?: string | null;

  @ManyToOne(() => SubscriptionEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subscription_id' })
  subscription?: SubscriptionEntity;

  /** Confirmation code; encrypted at rest via AES-256-GCM. */
  @Column({
    type: 'text',
    name: 'confirmation_code',
    transformer: createAes256GcmTransformer(),
  })
  confirmationCode!: string;

  @Column({ type: 'timestamp', name: 'expires_at' })
  expiresAt!: Date;

  @Column({ type: 'timestamp', nullable: true, name: 'code_verified_at' })
  codeVerifiedAt?: Date;

  /** Wrong confirmation codes entered; the request is invalidated at {@link PUBLIC_WITHDRAWAL_MAX_CODE_ATTEMPTS}. */
  @Column({ type: 'int', name: 'failed_code_attempts', default: 0 })
  failedCodeAttempts!: number;

  /** SHA-256 (hex) of the confirmation token issued by a successful code check; `confirm` requires the token. */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'confirmation_token_hash' })
  confirmationTokenHash?: string | null;

  @Column({ type: 'timestamp', nullable: true, name: 'confirmed_at' })
  confirmedAt?: Date;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
