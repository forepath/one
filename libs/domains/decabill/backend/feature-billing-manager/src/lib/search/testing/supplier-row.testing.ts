import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Columns that the library reads from the table of another area. */
@Entity('billing_supplier_profiles')
export class SupplierRow {
  @PrimaryColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id' })
  tenantId!: string;

  @Column({ name: 'supplier_number' })
  supplierNumber!: string;

  @Column({ name: 'first_name' })
  firstName!: string;

  @Column({ name: 'last_name' })
  lastName!: string;

  @Column({ name: 'company' })
  company!: string;

  @Column({ name: 'email' })
  email!: string;
}
