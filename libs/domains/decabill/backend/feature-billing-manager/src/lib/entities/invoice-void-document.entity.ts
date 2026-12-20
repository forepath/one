import { Column, CreateDateColumn, Entity, JoinColumn, OneToOne, PrimaryGeneratedColumn } from 'typeorm';

import { InvoiceEntity } from './invoice.entity';

@Entity('billing_invoice_void_documents')
export class InvoiceVoidDocumentEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'uuid', unique: true, name: 'invoice_id' })
  invoiceId!: string;

  @OneToOne(() => InvoiceEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'invoice_id' })
  invoice?: InvoiceEntity;

  @Column({ type: 'varchar', length: 64, name: 'document_number' })
  documentNumber!: string;

  @Column({ type: 'varchar', length: 512, name: 'pdf_storage_key' })
  pdfStorageKey!: string;

  /** Optional free-text note printed on the credit note and embedded as invoice note (BT-22). */
  @Column({ type: 'text', nullable: true, name: 'note' })
  note?: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  /**
   * Output language the document was produced in (`en`, `de`), frozen at issue: regenerated PDFs, derived documents
   * and copies reuse it. Null only on rows created before multi-language outputs (treated as `en`).
   */
  @Column({ type: 'varchar', length: 8, nullable: true, name: 'language' })
  language?: string | null;
}
