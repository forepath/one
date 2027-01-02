import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** Last check of the operator's account at a registrar: prepaid balance and problems, for staff to-dos. */
@Entity('billing_domain_registrar_states')
@Index('uq_billing_domain_registrar_states', ['tenantId', 'providerId'], { unique: true })
export class DomainRegistrarStateEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 64, name: 'provider_id' })
  providerId!: string;

  /** Null for registrars without a prepaid balance. */
  @Column({ type: 'numeric', precision: 14, scale: 2, name: 'balance', nullable: true })
  balance!: string | null;

  @Column({ type: 'varchar', length: 3, name: 'currency', nullable: true })
  currency!: string | null;

  /** Below the amount of the settings when it was checked. */
  @Column({ type: 'boolean', name: 'balance_low', default: false })
  balanceLow!: boolean;

  /** Stable reason (see `RegistrarError.code`) when the account could not be read. */
  @Column({ type: 'varchar', length: 40, name: 'error_code', nullable: true })
  errorCode!: string | null;

  @Column({ type: 'timestamptz', name: 'checked_at' })
  checkedAt!: Date;
}
