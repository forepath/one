import { createJsonAes256GcmTransformer } from '@forepath/shared/backend';
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';

import { CustomerTrustLevel } from '../trust-score/trust-score.types';

/**
 * Employee profile of an admin or manager account (`EMP-{nnnnnn}`): contact and address data of the staff member,
 * maintained by admins only. Bound to one user; it keeps its own tenant so it survives a demotion or the deletion of
 * the account ("former" employee, derived from the user's live role).
 */
@Entity('billing_employee_profiles')
@Unique('uq_billing_employee_profiles_number_scope_number', ['numberScope', 'employeeNumber'])
export class EmployeeProfileEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'user_id', unique: true })
  userId!: string;

  @Column({ type: 'varchar', length: 50, name: 'employee_number' })
  employeeNumber!: string;

  /** `__shared__` when TENANTS_SHARED_NUMBERS is enabled; otherwise the tenant id. */
  @Column({ type: 'varchar', length: 64, name: 'number_scope', default: '__shared__' })
  numberScope!: string;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'first_name' })
  firstName?: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'last_name' })
  lastName?: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'address_line_1' })
  addressLine1?: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'address_line_2' })
  addressLine2?: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true, name: 'postal_code' })
  postalCode?: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'city' })
  city?: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'state' })
  state?: string | null;

  @Column({ type: 'varchar', length: 2, nullable: true, name: 'country' })
  country?: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'email' })
  email?: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true, name: 'phone' })
  phone?: string | null;

  /** Admin-only key/value map for external-system linkage (HR, payroll); encrypted at rest via AES-256-GCM. */
  @Column({
    type: 'text',
    name: 'custom_data',
    nullable: true,
    transformer: createJsonAes256GcmTransformer(),
  })
  customData!: Record<string, string>;

  /**
   * Internal hourly cost rate (net) in `hourlyCostRateCurrency`: what an hour of this employee costs the company.
   * Admin-only HR data; other currencies carry explicit rates (`billing_catalog_prices`, `employee_hourly_rate`).
   */
  @Column({ type: 'decimal', precision: 12, scale: 4, nullable: true, name: 'hourly_cost_rate_net' })
  hourlyCostRateNet?: number | string | null;

  @Column({ type: 'varchar', length: 3, nullable: true, name: 'hourly_cost_rate_currency' })
  hourlyCostRateCurrency?: string | null;

  @Column({ type: 'integer', nullable: true, name: 'trust_score' })
  trustScore?: number | null;

  @Column({ type: 'varchar', length: 16, nullable: true, name: 'trust_level' })
  trustLevel?: CustomerTrustLevel | null;

  @Column({ type: 'timestamp', nullable: true, name: 'trust_score_updated_at' })
  trustScoreUpdatedAt?: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;

  /**
   * Preferred output language (`en`, `de`) of documents and emails addressed to this person; null follows the
   * default (`BILLING_DEFAULT_LANGUAGE`, else English). Changes only affect future outputs.
   */
  @Column({ type: 'varchar', length: 8, nullable: true, name: 'language' })
  language?: string | null;
}
