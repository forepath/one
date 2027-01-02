import { decimalTransformer } from '@forepath/shared/backend/util-database';
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** Tenant dunning level (built-in defaults apply while a tenant has no rows). */
/** Per-language overrides of a dunning level's texts. */
export type DunningLevelTranslations = Partial<
  Record<string, { name?: string | null; introText?: string | null; closingText?: string | null }>
>;

@Entity('billing_dunning_levels')
export class DunningLevelEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'int', name: 'level' })
  level!: number;

  @Column({ type: 'varchar', length: 100, name: 'name' })
  name!: string;

  /** Level 1: days after the invoice due date; later levels: days after the previous notice's deadline. */
  @Column({ type: 'int', name: 'days_after_previous' })
  daysAfterPrevious!: number;

  @Column({ type: 'int', name: 'payment_deadline_days' })
  paymentDeadlineDays!: number;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 4,
    name: 'cost_reimbursement',
    default: 0,
    transformer: decimalTransformer,
  })
  costReimbursement!: number;

  @Column({ type: 'text', nullable: true, name: 'intro_text' })
  introText!: string | null;

  @Column({ type: 'text', nullable: true, name: 'closing_text' })
  closingText!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;

  /**
   * Texts in further languages (`{ de: { name, introText, closingText } }`); the plain columns hold the
   * default-language texts and are used when a language has no (or an empty) translation.
   */
  @Column({ type: 'jsonb', nullable: true, name: 'translations' })
  translations?: DunningLevelTranslations | null;
}
