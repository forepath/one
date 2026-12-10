import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('billing_employee_number_sequences')
export class EmployeeNumberSequenceEntity {
  @PrimaryColumn({ type: 'varchar', length: 64, name: 'scope_key' })
  scopeKey!: string;

  @Column({ type: 'int', default: 0, name: 'last_value' })
  lastValue!: number;
}
