import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import type { DocumentEventType } from '../constants/document.constants';

/** Append-only log of a document (feeds the protocol pages and the activity view). */
@Entity('billing_document_events')
@Index('idx_billing_document_events_document', ['documentId', 'createdAt'])
export class DocumentEventEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'document_id' })
  documentId!: string;

  @Column({ type: 'uuid', nullable: true, name: 'party_id' })
  partyId?: string | null;

  @Column({ type: 'varchar', length: 24, name: 'type' })
  type!: DocumentEventType;

  @Column({ type: 'uuid', nullable: true, name: 'actor_user_id' })
  actorUserId?: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true, name: 'ip_address' })
  ipAddress?: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true, name: 'user_agent' })
  userAgent?: string | null;

  /** Small structured details (reason, channel, counts); never secrets. */
  @Column({ type: 'jsonb', nullable: true, name: 'details' })
  details?: Record<string, unknown> | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
