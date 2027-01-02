import type { DocumentLinkType } from '@decabill/documents-api';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { DocumentLinkEntity } from '../entities/document-link.entity';

/** Links between documents and business objects (tenant scoped). */
@Injectable()
export class DocumentLinksRepository {
  constructor(@InjectRepository(DocumentLinkEntity) private readonly repository: Repository<DocumentLinkEntity>) {}

  async listForDocument(documentId: string, manager?: EntityManager): Promise<DocumentLinkEntity[]> {
    return await this.repo(manager).find({
      where: { documentId, tenantId: getTenantIdOrDefault() },
      order: { createdAt: 'ASC' },
    });
  }

  async findOne(documentId: string, linkId: string, manager?: EntityManager): Promise<DocumentLinkEntity | null> {
    return await this.repo(manager).findOne({ where: { id: linkId, documentId, tenantId: getTenantIdOrDefault() } });
  }

  async exists(
    documentId: string,
    linkType: DocumentLinkType,
    targetId: string,
    manager?: EntityManager,
  ): Promise<boolean> {
    return (
      (await this.repo(manager).count({
        where: { documentId, linkType, targetId, tenantId: getTenantIdOrDefault() },
      })) > 0
    );
  }

  async countForDocument(documentId: string, manager?: EntityManager): Promise<number> {
    return await this.repo(manager).count({ where: { documentId, tenantId: getTenantIdOrDefault() } });
  }

  /** Each document counts once. */
  async countDocumentsOf(linkType: DocumentLinkType, targetId: string): Promise<number> {
    const row = await this.repository
      .createQueryBuilder('link')
      .select('COUNT(DISTINCT link.documentId)', 'total')
      .where('link.targetId = :targetId AND link.tenantId = :tenantId AND link.linkType = :linkType', {
        targetId,
        tenantId: getTenantIdOrDefault(),
        linkType,
      })
      .getRawOne<{ total: string }>();

    return Number(row?.total ?? 0);
  }

  async create(
    data: { documentId: string; linkType: DocumentLinkType; targetId: string; createdByUserId?: string | null },
    manager?: EntityManager,
  ): Promise<DocumentLinkEntity> {
    const repository = this.repo(manager);

    return await repository.save(repository.create({ ...data, tenantId: getTenantIdOrDefault() }));
  }

  async delete(documentId: string, linkId: string, manager?: EntityManager): Promise<boolean> {
    const result = await this.repo(manager).delete({ id: linkId, documentId, tenantId: getTenantIdOrDefault() });

    return (result.affected ?? 0) > 0;
  }

  /** Ids of the documents linked to a target (newest links first). */
  async documentIdsForTarget(linkType: DocumentLinkType, targetId: string): Promise<string[]> {
    const links = await this.repository.find({
      select: { documentId: true },
      where: { linkType, targetId, tenantId: getTenantIdOrDefault() },
      order: { createdAt: 'DESC' },
      take: 1000,
    });

    return [...new Set(links.map((link) => link.documentId))];
  }

  private repo(manager?: EntityManager): Repository<DocumentLinkEntity> {
    return manager ? manager.getRepository(DocumentLinkEntity) : this.repository;
  }
}
