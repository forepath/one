import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Columns that the library reads from the table of another area. */
@Entity('billing_customer_profiles')
export class CustomerRow {
  @PrimaryColumn('uuid')
  id!: string;

  @Column({ name: 'user_id' })
  userId!: string;

  @Column({ name: 'customer_number' })
  customerNumber!: string;

  @Column({ name: 'first_name' })
  firstName!: string;

  @Column({ name: 'last_name' })
  lastName!: string;

  @Column({ name: 'company' })
  company!: string;

  @Column({ name: 'email' })
  email!: string;

  @Column({ name: 'phone' })
  phone!: string;
}
