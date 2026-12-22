import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

/** Random IPv6 unique local /48 per tenant (RFC 4193); every network gets a /64 of it. */
@Entity('billing_interconnect_ula')
export class InterconnectUlaEntity {
  @PrimaryColumn({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 43, name: 'prefix' })
  prefix!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
