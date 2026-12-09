import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** Catalog picture of a service plan (signed file registry entry, ordered by `position`; the first is the cover). */
@Entity('billing_service_plan_images')
@Index('idx_billing_service_plan_images_plan', ['tenantId', 'planId'])
export class ServicePlanImageEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'plan_id' })
  planId!: string;

  @Column({ type: 'uuid', nullable: true, name: 'stored_file_id' })
  storedFileId!: string | null;

  @Column({ type: 'varchar', length: 512, name: 'storage_key' })
  storageKey!: string;

  @Column({ type: 'varchar', length: 255, name: 'file_name' })
  fileName!: string;

  @Column({ type: 'varchar', length: 128, name: 'content_type' })
  contentType!: string;

  @Column({ type: 'bigint', name: 'byte_size' })
  byteSize!: string;

  /** Alternative text for the picture (accessibility). */
  @Column({ type: 'varchar', length: 255, nullable: true, name: 'alt_text' })
  altText!: string | null;

  @Column({ type: 'int', name: 'position', default: 0 })
  position!: number;

  @Column({ type: 'uuid', nullable: true, name: 'created_by_user_id' })
  createdByUserId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
