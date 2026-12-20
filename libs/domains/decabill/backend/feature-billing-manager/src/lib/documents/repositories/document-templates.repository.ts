import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, EntityManager, In, Repository } from 'typeorm';

import { DocumentTemplateVersionEntity } from '../entities/document-template-version.entity';
import { DocumentTemplateEntity } from '../entities/document-template.entity';

export interface TemplateListParams {
  limit: number;
  offset: number;
  search?: string;
  includeArchived?: boolean;
}

/** Document templates (masters with draft definitions) and their immutable published versions, scoped to the tenant. */
@Injectable()
export class DocumentTemplatesRepository {
  constructor(
    @InjectRepository(DocumentTemplateEntity)
    private readonly templates: Repository<DocumentTemplateEntity>,
    @InjectRepository(DocumentTemplateVersionEntity)
    private readonly versions: Repository<DocumentTemplateVersionEntity>,
  ) {}

  async list(params: TemplateListParams): Promise<{ items: DocumentTemplateEntity[]; total: number }> {
    const qb = this.templates
      .createQueryBuilder('template')
      .where('template.tenant_id = :tenantId', { tenantId: getTenantIdOrDefault() });

    if (!params.includeArchived) {
      qb.andWhere('template.archived_at IS NULL');
    }

    const search = params.search?.trim();

    if (search) {
      const pattern = `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

      qb.andWhere(
        new Brackets((where) => {
          where
            .where('template.name ILIKE :pattern', { pattern })
            .orWhere('template.number ILIKE :pattern', { pattern })
            .orWhere('template.description ILIKE :pattern', { pattern });
        }),
      );
    }

    const [items, total] = await qb
      .orderBy('template.updated_at', 'DESC')
      .addOrderBy('template.id', 'ASC')
      .take(params.limit)
      .skip(params.offset)
      .getManyAndCount();

    return { items, total };
  }

  async findById(id: string): Promise<DocumentTemplateEntity | null> {
    return await this.templates.findOne({ where: { id, tenantId: getTenantIdOrDefault() } });
  }

  async findByIdOrThrow(id: string): Promise<DocumentTemplateEntity> {
    const template = await this.findById(id);

    if (!template) {
      throw new NotFoundException(`Template with ID ${id} not found`);
    }

    return template;
  }

  async findByIds(ids: string[]): Promise<DocumentTemplateEntity[]> {
    if (!ids.length) return [];

    return await this.templates.find({ where: { id: In([...new Set(ids)]), tenantId: getTenantIdOrDefault() } });
  }

  async create(data: Partial<DocumentTemplateEntity>, manager?: EntityManager): Promise<DocumentTemplateEntity> {
    const repository = manager ? manager.getRepository(DocumentTemplateEntity) : this.templates;

    return await repository.save(repository.create({ ...data, tenantId: getTenantIdOrDefault() }));
  }

  async save(template: DocumentTemplateEntity, manager?: EntityManager): Promise<DocumentTemplateEntity> {
    const repository = manager ? manager.getRepository(DocumentTemplateEntity) : this.templates;

    return await repository.save(template);
  }

  /** Runs `work` in a transaction holding a row lock on the template (publishing). */
  async withLockedTemplate<T>(
    id: string,
    work: (template: DocumentTemplateEntity, manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    return await this.templates.manager.transaction(async (manager) => {
      const template = await manager.getRepository(DocumentTemplateEntity).findOne({
        where: { id, tenantId: getTenantIdOrDefault() },
        lock: { mode: 'pessimistic_write' },
      });

      if (!template) {
        throw new NotFoundException(`Template with ID ${id} not found`);
      }

      return await work(template, manager);
    });
  }

  async createVersion(
    data: Pick<
      DocumentTemplateVersionEntity,
      'templateId' | 'version' | 'definition' | 'buildingBlockVersions' | 'artifacts' | 'publishedByUserId'
    >,
    manager?: EntityManager,
  ): Promise<DocumentTemplateVersionEntity> {
    const repository = manager ? manager.getRepository(DocumentTemplateVersionEntity) : this.versions;

    return await repository.save(repository.create({ ...data, tenantId: getTenantIdOrDefault() }));
  }

  async listVersions(templateId: string): Promise<DocumentTemplateVersionEntity[]> {
    return await this.versions.find({
      where: { templateId, tenantId: getTenantIdOrDefault() },
      order: { version: 'DESC' },
    });
  }

  async findVersion(versionId: string, templateId?: string): Promise<DocumentTemplateVersionEntity | null> {
    return await this.versions.findOne({
      where: { id: versionId, tenantId: getTenantIdOrDefault(), ...(templateId ? { templateId } : {}) },
    });
  }

  async findVersionsByIds(ids: string[]): Promise<DocumentTemplateVersionEntity[]> {
    if (!ids.length) return [];

    return await this.versions.find({ where: { id: In([...new Set(ids)]), tenantId: getTenantIdOrDefault() } });
  }
}
