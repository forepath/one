import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';

import { DocumentPartyEntity } from '../entities/document-party.entity';

/** Parties of documents (tenant scoped). Signing state changes are made by the signing services. */
@Injectable()
export class DocumentPartiesRepository {
  constructor(@InjectRepository(DocumentPartyEntity) private readonly repository: Repository<DocumentPartyEntity>) {}

  /** Parties of a document in signing order (copy recipients last). */
  async listForDocument(documentId: string, manager?: EntityManager): Promise<DocumentPartyEntity[]> {
    const parties = await this.repo(manager).find({
      where: { documentId, tenantId: getTenantIdOrDefault() },
      order: { signingOrder: 'ASC', createdAt: 'ASC' },
    });

    return parties.sort((a, b) => Number(a.action === 'cc') - Number(b.action === 'cc'));
  }

  async listForDocuments(documentIds: string[]): Promise<DocumentPartyEntity[]> {
    if (!documentIds.length) return [];

    return await this.repository.find({
      where: { documentId: In(documentIds), tenantId: getTenantIdOrDefault() },
      order: { signingOrder: 'ASC', createdAt: 'ASC' },
    });
  }

  async getById(documentId: string, partyId: string, manager?: EntityManager): Promise<DocumentPartyEntity> {
    const party = await this.repo(manager).findOne({
      where: { id: partyId, documentId, tenantId: getTenantIdOrDefault() },
    });

    if (!party) {
      throw new NotFoundException(`Party with ID ${partyId} not found`);
    }

    return party;
  }

  /** Replaces every party of a draft. */
  async replaceForDraft(
    documentId: string,
    parties: Array<Partial<DocumentPartyEntity>>,
    manager: EntityManager,
  ): Promise<DocumentPartyEntity[]> {
    const repository = this.repo(manager);
    const tenantId = getTenantIdOrDefault();

    await repository.delete({ documentId, tenantId });

    if (!parties.length) return [];

    return await repository.save(parties.map((party) => repository.create({ ...party, documentId, tenantId })));
  }

  async create(data: Partial<DocumentPartyEntity>, manager?: EntityManager): Promise<DocumentPartyEntity> {
    const repository = this.repo(manager);

    return await repository.save(repository.create({ ...data, tenantId: getTenantIdOrDefault() }));
  }

  async update(id: string, data: Partial<DocumentPartyEntity>, manager?: EntityManager): Promise<void> {
    await this.repo(manager).update({ id, tenantId: getTenantIdOrDefault() }, data);
  }

  private repo(manager?: EntityManager): Repository<DocumentPartyEntity> {
    return manager ? manager.getRepository(DocumentPartyEntity) : this.repository;
  }
}
