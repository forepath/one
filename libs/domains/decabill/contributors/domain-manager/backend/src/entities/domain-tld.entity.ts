import type { RegistrarCapabilities, RegistrarContactField } from '@forepath/decabill/backend/util-contributor-host';
import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** Price list and features of a registrar, read once a day from the operator's account. */
@Entity('billing_domain_tlds')
@Index('uq_billing_domain_tlds', ['tenantId', 'providerId', 'tld'], { unique: true })
export class DomainTldEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 64, name: 'provider_id' })
  providerId!: string;

  @Column({ type: 'varchar', length: 63, name: 'tld' })
  tld!: string;

  @Column({ type: 'varchar', length: 3, name: 'currency' })
  currency!: string;

  @Column({ type: 'numeric', precision: 12, scale: 4, name: 'register_price', nullable: true })
  registerPrice!: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 4, name: 'renew_price', nullable: true })
  renewPrice!: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 4, name: 'transfer_price', nullable: true })
  transferPrice!: string | null;

  @Column({ type: 'jsonb', name: 'capabilities' })
  capabilities!: RegistrarCapabilities;

  @Column({ type: 'jsonb', name: 'contact_fields', default: () => "'[]'::jsonb" })
  contactFields!: RegistrarContactField[];

  @Column({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;
}
