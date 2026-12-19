import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import type { DocumentFieldType } from '../constants/document.constants';

/** Area of a field on a content PDF page (normalized 0..1, origin top left). */
export interface DocumentFieldArea {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Field of a sent document: who fills it, where it is (measured from the rendered content PDF) and its value. */
@Entity('billing_document_fields')
@Index('uq_billing_document_fields_key', ['documentId', 'fieldKey'], { unique: true })
export class DocumentFieldEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'document_id' })
  documentId!: string;

  @Column({ type: 'varchar', length: 64, name: 'field_key' })
  fieldKey!: string;

  @Column({ type: 'varchar', length: 16, name: 'type' })
  type!: DocumentFieldType;

  @Column({ type: 'varchar', length: 32, name: 'role_key' })
  roleKey!: string;

  @Column({ type: 'boolean', default: true, name: 'required' })
  required!: boolean;

  @Column({ type: 'varchar', length: 40, name: 'block_id' })
  blockId!: string;

  @Column({ type: 'jsonb', name: 'areas' })
  areas!: DocumentFieldArea[];

  /** Text value (text, name, date, location, checkbox `true`/`false`); images live in the signature evidence. */
  @Column({ type: 'varchar', length: 1000, nullable: true, name: 'value' })
  value?: string | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'filled_at' })
  filledAt?: Date | null;
}
