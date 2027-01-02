import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity('billing_supplier_contracts')
@Unique('uq_billing_supplier_contracts_supplier_number', ['supplierId', 'contractNumber'])
export class SupplierContractEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'uuid', name: 'supplier_id' })
  supplierId!: string;

  @Column({ type: 'varchar', length: 128, name: 'contract_number' })
  contractNumber!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
