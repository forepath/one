import { DocumentPartyAction, DocumentPartyKind, DocumentPartyStatus, DocumentStatus } from '@decabill/documents-api';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, EntityManager, In, Repository, type SelectQueryBuilder } from 'typeorm';

import { DocumentEntity } from '../entities/document.entity';
import type {
  AdminDocumentListParams,
  CustomerDocumentListParams,
  DocumentListPage,
} from '../types/document-lists.types';

/** These signers do not know the document yet, or no longer take part. */
const HIDDEN_PARTY_STATUSES = [DocumentPartyStatus.PENDING, DocumentPartyStatus.REPLACED];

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

  /** Rows that are locked with `lockByIdOrThrow` stay locked until `work` is done. */
  async inTransaction<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    return await this.repository.manager.transaction(work);
  }

  async findById(id: string, manager?: EntityManager): Promise<DocumentEntity | null> {
    return await this.repo(manager).findOne({ where: { id, tenantId: getTenantIdOrDefault() } });
  }

  /** Whether a signed document of the tenant has this file. */
  async hasFinalFile(storageKey: string): Promise<boolean> {
    return await this.repository.exists({ where: { tenantId: getTenantIdOrDefault(), finalStorageKey: storageKey } });
  }

  async getById(id: string, manager?: EntityManager): Promise<DocumentEntity> {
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

    return await this.getById(id, manager);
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

  /** Which customers see these documents, by the same rule as {@link customerQuery}. */
  async listCustomersWhoSee(ids: readonly string[]): Promise<Map<string, string[]>> {
    const readers = new Map<string, string[]>();

    if (!ids.length) return readers;

    const rows: { id: string; userId: string }[] = await this.repository.query(
      `SELECT document.id AS "id", party.user_id AS "userId"
       FROM billing_documents document
       JOIN billing_document_parties party ON party.document_id = document.id AND party.tenant_id = document.tenant_id
       WHERE document.tenant_id = $1 AND document.id = ANY($2::uuid[]) AND document.status <> $3
         AND party.kind = $4 AND party.user_id IS NOT NULL
         AND ((party.action = $5 AND party.status <> ALL($6)) OR (party.action = $7 AND document.status = $8))
       UNION
       SELECT document.id, document.customer_user_id
       FROM billing_documents document
       WHERE document.tenant_id = $1 AND document.id = ANY($2::uuid[]) AND document.status <> $3
         AND document.shared_with_customer = true AND document.customer_user_id IS NOT NULL`,
      [
        getTenantIdOrDefault(),
        [...ids],
        DocumentStatus.DRAFT,
        DocumentPartyKind.CUSTOMER,
        DocumentPartyAction.SIGN,
        HIDDEN_PARTY_STATUSES,
        DocumentPartyAction.CC,
        DocumentStatus.COMPLETED,
      ],
    );

    for (const { id, userId } of rows) readers.set(id, [...(readers.get(id) ?? []), userId]);

    return readers;
  }

  async listByIds(ids: string[]): Promise<DocumentEntity[]> {
    if (!ids.length) return [];

    return await this.repository.find({ where: { id: In(ids), tenantId: getTenantIdOrDefault() } });
  }

  /**
   * Customer visibility: never drafts; the customer is a signing party that was invited (or later), a copy recipient
   * of a completed document, or the document is shared with the customer it belongs to.
   */
  customerQuery(userId: string): SelectQueryBuilder<DocumentEntity> {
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
                hiddenStatuses: HIDDEN_PARTY_STATUSES,
                completed: DocumentStatus.COMPLETED,
              },
            )
            .orWhere('(document.shared_with_customer = true AND document.customer_user_id = :userId)', { userId });
        }),
      );
  }

  private repo(manager?: EntityManager): Repository<DocumentEntity> {
    return manager ? manager.getRepository(DocumentEntity) : this.repository;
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
