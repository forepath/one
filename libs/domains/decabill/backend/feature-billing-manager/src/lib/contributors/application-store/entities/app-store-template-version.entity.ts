import type { LintIssue, TemplateManifest } from '@forepath/decabill/shared/util-app-store';
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import { AppStoreRepositoryEntity } from './app-store-repository.entity';

/**
 * Verified files of one template version (every file matched the sha256 of the signed index), the parsed manifest
 * and the lint result. Rows are replaced on every successful sync of their repository.
 */
@Entity('billing_app_store_template_versions')
@Index('uq_billing_app_store_template_versions', ['repositoryId', 'app', 'version'], { unique: true })
export class AppStoreTemplateVersionEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'repository_id' })
  repositoryId!: string;

  @ManyToOne(() => AppStoreRepositoryEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'repository_id' })
  repository?: AppStoreRepositoryEntity;

  @Column({ type: 'varchar', length: 64, name: 'app' })
  app!: string;

  @Column({ type: 'varchar', length: 64, name: 'version' })
  version!: string;

  @Column({ type: 'jsonb', name: 'manifest' })
  manifest!: TemplateManifest;

  @Column({ type: 'text', name: 'compose_yaml' })
  composeYaml!: string;

  /** Replaces `compose.yaml` in swarms; null: the same file serves both. */
  @Column({ type: 'text', name: 'compose_swarm_yaml', nullable: true })
  composeSwarmYaml!: string | null;

  @Column({ type: 'text', name: 'readme_en', nullable: true })
  readmeEn!: string | null;

  @Column({ type: 'text', name: 'readme_de', nullable: true })
  readmeDe!: string | null;

  /** Icon of the app (`icon.svg`), served as an image only. */
  @Column({ type: 'text', name: 'icon_svg', nullable: true })
  iconSvg!: string | null;

  @Column({ type: 'jsonb', name: 'lint', default: () => "'[]'" })
  lint!: LintIssue[];

  @Column({ type: 'boolean', name: 'installable', default: false })
  installable!: boolean;

  /** sha256 over the version's files (as listed in the index). */
  @Column({ type: 'varchar', length: 64, name: 'digest' })
  digest!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
