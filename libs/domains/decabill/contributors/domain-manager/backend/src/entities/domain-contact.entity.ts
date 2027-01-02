import type { RegistrarContact } from '@forepath/decabill/backend/util-contributor-host';
import { createJsonAes256GcmTransformer } from '@shared/backend/util-crypto';
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** Owner or other contact of domains. The personal data is encrypted; `label` is what lists show. */
@Entity('billing_domain_contacts')
@Index('ix_billing_domain_contacts_user', ['tenantId', 'userId'])
export class DomainContactEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', length: 100, name: 'label' })
  label!: string;

  @Column({ type: 'text', name: 'data', transformer: createJsonAes256GcmTransformer() })
  data!: RegistrarContact;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
