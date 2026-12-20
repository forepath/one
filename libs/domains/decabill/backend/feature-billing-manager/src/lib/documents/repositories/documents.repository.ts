import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, EntityManager, In, Repository, type SelectQueryBuilder } from 'typeorm';

import {
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentStatus,
} from '../constants/document.constants';
import { DocumentEntity } from '../entities/document.entity';

export interface AdminDocumentListParams {
  limit: number;
  offset: number;
  status?: DocumentStatus;
  search?: string;
  /** Restrict to these ids (documents linked to a target). */
  ids?: string[];
}

export interface CustomerDocumentListParams {
  limit: number;
  offset: number;
  status?: DocumentStatus;
  search?: string;
}

export interface DocumentListPage {
  items: DocumentEntity[];
  total: number;
}

/** Escapes `%`, `_` and `\` for ILIKE patterns. */
function likePattern(search: string): string {
  return `%${search.trim().replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/**
 * Documents of the current tenant. Every read is tenant scoped; customer reads additionally apply the visibility
 * rules (party, copy recipient once completed, shared with the linked customer).
 */
@Injectable()
export class DocumentsRepository {
  constructor(@InjectRepository(DocumentEntity) private readonly repository: Repository<DocumentEntity>) {}

  private repo(manager?: EntityManager): Repository<DocumentEntity> {
    return manager ? manager.getRepository(DocumentEntity) : this.repository;
  }

  async findById(id: string, manager?: EntityManager): Promise<DocumentEntity | null> {
    return await this.repo(manager).findOne({ where: { id, tenantId: getTenantIdOrDefault() } });
  }

  async findByIdOrThrow(id: string, manager?: EntityManager): Promise<DocumentEntity> {
    const document = await this.findById(id, manager);

    if (!document) {
      throw new NotFoundException(`Document with ID ${id} not found`);
    }

    return document;
  }

  /** Locks the row for the rest of the transaction (send, void, party changes). */
  async lockByIdOrThrow(id: string, manager: EntityManager): Promise<DocumentEntity> {
    const document = await manager
      .getRepository(DocumentEntity)
      .createQueryBuilder('document')
      .setLock('pessimistic_write')
      .where('document.id = :id', { id })
      .andWhere('document.tenant_id = :tenantId', { tenantId: getTenantIdOrDefault() })
      .getOne();

    if (!document) {
      throw new NotFoundException(`Document with ID ${id} not found`);
    }

    return document;
  }

  async create(data: Partial<DocumentEntity>, manager?: EntityManager): Promise<DocumentEntity> {
    const repository = this.repo(manager);

    return await repository.save(repository.create({ ...data, tenantId: getTenantIdOrDefault() }));
  }

  async update(id: string, data: Partial<DocumentEntity>, manager?: EntityManager): Promise<DocumentEntity> {
    await this.repo(manager).update({ id, tenantId: getTenantIdOrDefault() }, data);

    return await this.findByIdOrThrow(id, manager);
  }

  /** Deletes a draft (parties, links and fields go with it through the foreign keys). */
  async deleteDraft(id: string, manager?: EntityManager): Promise<boolean> {
    const result = await this.repo(manager).delete({
      id,
      tenantId: getTenantIdOrDefault(),
      status: DocumentStatus.DRAFT,
    });

    return (result.affected ?? 0) > 0;
  }

  async listForAdmin(params: AdminDocumentListParams): Promise<DocumentListPage> {
    if (params.ids && !params.ids.length) {
      return { items: [], total: 0 };
    }

    const qb = this.repository
      .createQueryBuilder('document')
      .where('document.tenant_id = :tenantId', { tenantId: getTenantIdOrDefault() });

    if (params.ids) qb.andWhere('document.id IN (:...ids)', { ids: params.ids });

    if (params.status) qb.andWhere('document.status = :status', { status: params.status });

    this.applySearch(qb, params.search);

    const [items, total] = await qb
      .orderBy('document.created_at', 'DESC')
      .addOrderBy('document.id', 'DESC')
      .take(params.limit)
      .skip(params.offset)
      .getManyAndCount();

    return { items, total };
  }

  /** Documents a customer account may see (see {@link applyCustomerVisibility}). */
  async listForCustomer(userId: string, params: CustomerDocumentListParams): Promise<DocumentListPage> {
    const qb = this.customerQuery(userId);

    if (params.status) qb.andWhere('document.status = :status', { status: params.status });

    this.applySearch(qb, params.search);

    const [items, total] = await qb
      .orderBy('document.sent_at', 'DESC', 'NULLS LAST')
      .addOrderBy('document.id', 'DESC')
      .take(params.limit)
      .skip(params.offset)
      .getManyAndCount();

    return { items, total };
  }

  async findVisibleToCustomer(userId: string, id: string): Promise<DocumentEntity | null> {
    return await this.customerQuery(userId).andWhere('document.id = :id', { id }).getOne();
  }

  async findByIds(ids: string[]): Promise<DocumentEntity[]> {
    if (!ids.length) return [];

    return await this.repository.find({ where: { id: In(ids), tenantId: getTenantIdOrDefault() } });
  }

  /**
   * Customer visibility: never drafts; the customer is a signing party that was invited (or later), a copy recipient
   * of a completed document, or the document is shared with the customer it belongs to.
   */
  private customerQuery(userId: string): SelectQueryBuilder<DocumentEntity> {
    return this.repository
      .createQueryBuilder('document')
      .where('document.tenant_id = :tenantId', { tenantId: getTenantIdOrDefault() })
      .andWhere('document.status <> :draft', { draft: DocumentStatus.DRAFT })
      .andWhere(
        new Brackets((visible) => {
          visible
            .where(
              `EXISTS (
                SELECT 1 FROM billing_document_parties party
                WHERE party.document_id = document.id
                  AND party.tenant_id = document.tenant_id
                  AND party.user_id = :userId
                  AND party.kind = :customerKind
                  AND (
                    (party.action = :sign AND party.status NOT IN (:...hiddenStatuses))
                    OR (party.action = :cc AND document.status = :completed)
                  )
              )`,
              {
                userId,
                customerKind: DocumentPartyKind.CUSTOMER,
                sign: DocumentPartyAction.SIGN,
                cc: DocumentPartyAction.CC,
                hiddenStatuses: [DocumentPartyStatus.PENDING, DocumentPartyStatus.REPLACED],
                completed: DocumentStatus.COMPLETED,
              },
            )
            .orWhere('(document.shared_with_customer = true AND document.customer_user_id = :userId)', { userId });
        }),
      );
  }

  private applySearch(qb: SelectQueryBuilder<DocumentEntity>, search?: string): void {
    const term = search?.trim().slice(0, 100);

    if (term) {
      qb.andWhere("(document.number ILIKE :search ESCAPE '\\' OR document.title ILIKE :search ESCAPE '\\')", {
        search: likePattern(term),
      });
    }
  }
}
