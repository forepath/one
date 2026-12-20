import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Counters of document (`DOC`, per year), template (`TPL`) and building block (`BLK`) numbers per number scope. */
@Entity('billing_document_number_sequences')
export class DocumentNumberSequenceEntity {
  @PrimaryColumn({ type: 'varchar', length: 64, name: 'scope_key' })
  scopeKey!: string;

  @PrimaryColumn({ type: 'varchar', length: 8, name: 'kind' })
  kind!: string;

  @PrimaryColumn({ type: 'int', name: 'year' })
  year!: number;

  @Column({ type: 'int', default: 0, name: 'last_value' })
  lastValue!: number;
}
