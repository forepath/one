import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { DocumentFieldEntity } from '../entities/document-field.entity';

/** Fields of sent documents (created once at send; values are filled by the signing services). */
@Injectable()
export class DocumentFieldsRepository {
  constructor(@InjectRepository(DocumentFieldEntity) private readonly repository: Repository<DocumentFieldEntity>) {}

  private repo(manager?: EntityManager): Repository<DocumentFieldEntity> {
    return manager ? manager.getRepository(DocumentFieldEntity) : this.repository;
  }

  async listForDocument(documentId: string, manager?: EntityManager): Promise<DocumentFieldEntity[]> {
    return await this.repo(manager).find({ where: { documentId, tenantId: getTenantIdOrDefault() } });
  }

  async createMany(
    documentId: string,
    fields: Array<Omit<Partial<DocumentFieldEntity>, 'documentId' | 'tenantId'>>,
    manager: EntityManager,
  ): Promise<DocumentFieldEntity[]> {
    const repository = this.repo(manager);
    const tenantId = getTenantIdOrDefault();

    await repository.delete({ documentId, tenantId });

    if (!fields.length) return [];

    return await repository.save(fields.map((field) => repository.create({ ...field, documentId, tenantId })));
  }
}
