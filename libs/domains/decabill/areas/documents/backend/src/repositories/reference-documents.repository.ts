import type { ReferenceDocumentOwner } from '@decabill/documents-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';

import { ReferenceDocumentEntity } from '../entities/reference-document.entity';

/** Files of references and of invoices of suppliers, always of the current tenant. */
@Injectable()
export class ReferenceDocumentsRepository {
  constructor(
    @InjectRepository(ReferenceDocumentEntity) private readonly documents: Repository<ReferenceDocumentEntity>,
  ) {}

  async findById(id: string): Promise<ReferenceDocumentEntity | null> {
    return await this.documents.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  /** Oldest first. */
  async listByOwners(
    ownerType: ReferenceDocumentOwner,
    ownerIds: readonly string[],
  ): Promise<ReferenceDocumentEntity[]> {
    if (!ownerIds.length) return [];

    return await this.documents.find({
      where: { ownerType, ownerId: In([...ownerIds]), tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  async countByOwner(ownerType: ReferenceDocumentOwner, ownerId: string): Promise<number> {
    return await this.documents.count({ where: { tenantId: getRequiredTenantId(), ownerType, ownerId } });
  }

  /** All references of the customer together. */
  async countByCustomer(userId: string): Promise<number> {
    return await this.documents.count({ where: { tenantId: getRequiredTenantId(), userId } });
  }

  async create(document: Partial<ReferenceDocumentEntity>): Promise<ReferenceDocumentEntity> {
    return await this.documents.save({ ...document, tenantId: getRequiredTenantId() } as ReferenceDocumentEntity);
  }

  async delete(id: string): Promise<void> {
    await this.documents.delete({ id });
  }

  async deleteByOwner(ownerType: ReferenceDocumentOwner, ownerId: string, manager?: EntityManager): Promise<void> {
    const documents = manager?.getRepository(ReferenceDocumentEntity) ?? this.documents;

    await documents.delete({ ownerType, ownerId, tenantId: getRequiredTenantId() });
  }
}
