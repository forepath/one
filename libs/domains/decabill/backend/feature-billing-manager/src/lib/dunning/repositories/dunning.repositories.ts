import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, type ObjectLiteral, Repository, type SelectQueryBuilder } from 'typeorm';

import { resolveNumberScopeKey } from '../../utils/number-scope.utils';
import { CollectionCaseStatus } from '../constants/collection.constants';
import { DunningStatus } from '../constants/dunning.constants';
import { CollectionCaseEventEntity } from '../entities/collection-case-event.entity';
import { CollectionCaseEntity } from '../entities/collection-case.entity';
import { DunningCaseEntity } from '../entities/dunning-case.entity';
import { DunningLevelEntity } from '../entities/dunning-level.entity';
import { DunningNoticeEntity } from '../entities/dunning-notice.entity';

/**
 * Case-insensitive substring search over a case list (like the billing ILIKE search fallback): invoice number, the
 * customer's company / name / email and optional extra columns. The customer is matched through an EXISTS sub-query
 * so list rows are not duplicated.
 */
function applyCaseSearch<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  alias: string,
  invoiceNumberColumn: string,
  search: string | undefined,
  extraColumns: string[] = [],
): void {
  const trimmed = search?.trim();

  if (!trimmed) {
    return;
  }

  const customerMatch = `EXISTS (
    SELECT 1 FROM users su LEFT JOIN billing_customer_profiles scp ON scp.user_id = su.id
     WHERE su.id = ${alias}.user_id AND (
       su.email ILIKE :caseSearch OR scp.company ILIKE :caseSearch OR scp.email ILIKE :caseSearch
       OR CONCAT_WS(' ', scp.first_name, scp.last_name) ILIKE :caseSearch))`;

  qb.andWhere(
    `(${[`${invoiceNumberColumn} ILIKE :caseSearch`, ...extraColumns.map((column) => `${column} ILIKE :caseSearch`), customerMatch].join(' OR ')})`,
    { caseSearch: `%${trimmed.slice(0, 200)}%` },
  );
}

@Injectable()
export class DunningLevelsRepository {
  constructor(@InjectRepository(DunningLevelEntity) private readonly repository: Repository<DunningLevelEntity>) {}

  async findForTenant(): Promise<DunningLevelEntity[]> {
    return await this.repository.find({ where: { tenantId: getRequiredTenantId() }, order: { level: 'ASC' } });
  }

  /** Replaces the tenant's levels as a whole (one transaction). */
  async replaceForTenant(levels: Array<Omit<DunningLevelEntity, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>>) {
    const tenantId = getRequiredTenantId();

    return await this.repository.manager.transaction(async (manager) => {
      const repo = manager.getRepository(DunningLevelEntity);

      await repo.delete({ tenantId });

      return await repo.save(levels.map((level) => repo.create({ ...level, tenantId })));
    });
  }

  async deleteForTenant(): Promise<void> {
    await this.repository.delete({ tenantId: getRequiredTenantId() });
  }
}

@Injectable()
export class DunningCasesRepository {
  constructor(@InjectRepository(DunningCaseEntity) private readonly repository: Repository<DunningCaseEntity>) {}

  async findById(id: string, manager?: EntityManager): Promise<DunningCaseEntity | null> {
    return await (manager?.getRepository(DunningCaseEntity) ?? this.repository).findOne({
      where: { id, tenantId: getRequiredTenantId() },
    });
  }

  async findByInvoiceId(invoiceId: string, manager?: EntityManager): Promise<DunningCaseEntity | null> {
    return await (manager?.getRepository(DunningCaseEntity) ?? this.repository).findOne({
      where: { invoiceId, tenantId: getRequiredTenantId() },
    });
  }

  /** Locks the case row for an update (inside the caller's transaction). */
  async lockById(id: string, manager: EntityManager): Promise<DunningCaseEntity | null> {
    return await manager
      .getRepository(DunningCaseEntity)
      .createQueryBuilder('c')
      .where('c.id = :id AND c.tenant_id = :tenantId', { id, tenantId: getRequiredTenantId() })
      .setLock('pessimistic_write')
      .getOne();
  }

  async lockByInvoiceId(invoiceId: string, manager: EntityManager): Promise<DunningCaseEntity | null> {
    return await manager
      .getRepository(DunningCaseEntity)
      .createQueryBuilder('c')
      .where('c.invoice_id = :invoiceId AND c.tenant_id = :tenantId', { invoiceId, tenantId: getRequiredTenantId() })
      .setLock('pessimistic_write')
      .getOne();
  }

  async save(entity: DunningCaseEntity, manager?: EntityManager): Promise<DunningCaseEntity> {
    return await (manager?.getRepository(DunningCaseEntity) ?? this.repository).save(entity);
  }

  create(dto: Partial<DunningCaseEntity>): DunningCaseEntity {
    return this.repository.create({ ...dto, tenantId: getRequiredTenantId() });
  }

  /** Open cases (active / paused / in collection) of a customer in the current tenant. */
  async findOpenByUserId(userId: string): Promise<DunningCaseEntity[]> {
    return await this.repository.find({
      where: {
        tenantId: getRequiredTenantId(),
        userId,
        status: In([DunningStatus.ACTIVE, DunningStatus.PAUSED, DunningStatus.IN_COLLECTION]),
      },
    });
  }

  /** Cases of the current tenant for the admin list (paged, newest first). */
  async findPage(params: {
    statuses?: DunningStatus[];
    dueOnly?: boolean;
    today: string;
    limit: number;
    offset: number;
    userId?: string;
    search?: string;
  }): Promise<{ items: DunningCaseEntity[]; total: number }> {
    const qb = this.repository
      .createQueryBuilder('c')
      .leftJoinAndSelect('c.invoice', 'invoice')
      .where('c.tenant_id = :tenantId', { tenantId: getRequiredTenantId() });

    applyCaseSearch(qb, 'c', 'invoice.invoice_number', params.search);

    if (params.statuses?.length) {
      qb.andWhere('c.status IN (:...statuses)', { statuses: params.statuses });
    }

    if (params.userId) {
      qb.andWhere('c.user_id = :userId', { userId: params.userId });
    }

    if (params.dueOnly) {
      qb.andWhere('c.next_action_on IS NOT NULL AND c.next_action_on <= :today', { today: params.today });
    }

    const [items, total] = await qb
      .orderBy('c.nextActionOn', 'ASC', 'NULLS LAST')
      .addOrderBy('c.createdAt', 'DESC')
      .take(params.limit)
      .skip(params.offset)
      .getManyAndCount();

    return { items, total };
  }

  /** Counts per status for the list views. */
  async countByStatus(today: string): Promise<Record<string, number>> {
    const rows: Array<{ status: string; due: string; total: string }> = await this.repository
      .createQueryBuilder('c')
      .select('c.status', 'status')
      .addSelect(`SUM(CASE WHEN c.next_action_on IS NOT NULL AND c.next_action_on <= :today THEN 1 ELSE 0 END)`, 'due')
      .addSelect('COUNT(*)', 'total')
      .where('c.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .setParameter('today', today)
      .groupBy('c.status')
      .getRawMany();
    const counts: Record<string, number> = { due: 0 };

    for (const row of rows) {
      counts[row.status] = Number(row.total);

      if (row.status === DunningStatus.ACTIVE) {
        counts['due'] = Number(row.due);
      }
    }

    return counts;
  }
}

@Injectable()
export class DunningNoticesRepository {
  constructor(@InjectRepository(DunningNoticeEntity) private readonly repository: Repository<DunningNoticeEntity>) {}

  async findById(id: string): Promise<DunningNoticeEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async findByInvoiceId(invoiceId: string): Promise<DunningNoticeEntity[]> {
    return await this.repository.find({
      where: { invoiceId, tenantId: getRequiredTenantId() },
      order: { level: 'ASC' },
    });
  }

  async findByCaseId(caseId: string, manager?: EntityManager): Promise<DunningNoticeEntity[]> {
    return await (manager?.getRepository(DunningNoticeEntity) ?? this.repository).find({
      where: { caseId, tenantId: getRequiredTenantId() },
      order: { level: 'ASC' },
    });
  }

  async save(entity: DunningNoticeEntity, manager?: EntityManager): Promise<DunningNoticeEntity> {
    return await (manager?.getRepository(DunningNoticeEntity) ?? this.repository).save(entity);
  }

  create(dto: Partial<DunningNoticeEntity>): DunningNoticeEntity {
    return this.repository.create({ ...dto, tenantId: getRequiredTenantId() });
  }

  async update(id: string, patch: Partial<DunningNoticeEntity>): Promise<void> {
    await this.repository.update({ id, tenantId: getRequiredTenantId() }, patch);
  }

  /** Email attachment / download authorization: the key belongs to a notice of the current tenant. */
  async existsByPdfStorageKey(storageKey: string): Promise<boolean> {
    return (await this.repository.count({ where: { pdfStorageKey: storageKey, tenantId: getRequiredTenantId() } })) > 0;
  }

  /** Delivery claim (like invoices): set `sent_at` only while unsent. */
  async claimDelivery(id: string, at: Date, via: string): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update(DunningNoticeEntity)
      .set({ sentAt: at, sentVia: via as never })
      .where('id = :id AND tenant_id = :tenantId AND sent_at IS NULL', { id, tenantId: getRequiredTenantId() })
      .execute();

    return (result.affected ?? 0) === 1;
  }

  /** Releases a claim only while it is still the given one. */
  async releaseDelivery(id: string, at: Date): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update(DunningNoticeEntity)
      .set({ sentAt: null, sentVia: null })
      .where('id = :id AND tenant_id = :tenantId AND sent_at = :at', { id, tenantId: getRequiredTenantId(), at })
      .execute();

    return (result.affected ?? 0) === 1;
  }
}

@Injectable()
export class CollectionCasesRepository {
  constructor(
    @InjectRepository(CollectionCaseEntity) private readonly repository: Repository<CollectionCaseEntity>,
    @InjectRepository(CollectionCaseEventEntity) private readonly events: Repository<CollectionCaseEventEntity>,
  ) {}

  async findById(id: string, manager?: EntityManager): Promise<CollectionCaseEntity | null> {
    return await (manager?.getRepository(CollectionCaseEntity) ?? this.repository).findOne({
      where: { id, tenantId: getRequiredTenantId() },
    });
  }

  async lockById(id: string, manager: EntityManager): Promise<CollectionCaseEntity | null> {
    return await manager
      .getRepository(CollectionCaseEntity)
      .createQueryBuilder('c')
      .where('c.id = :id AND c.tenant_id = :tenantId', { id, tenantId: getRequiredTenantId() })
      .setLock('pessimistic_write')
      .getOne();
  }

  /**
   * Provider callbacks carry no tenant: every case with this provider id (ids are unique per tenant only); the caller
   * keeps the one whose tenant's secret verifies the signature.
   */
  async findAllByProviderExternalId(provider: string, externalId: string): Promise<CollectionCaseEntity[]> {
    return await this.repository.find({ where: { provider, externalId }, take: 20 });
  }

  async findOpenByInvoiceId(invoiceId: string, manager?: EntityManager): Promise<CollectionCaseEntity | null> {
    return await (manager?.getRepository(CollectionCaseEntity) ?? this.repository)
      .createQueryBuilder('c')
      .where('c.invoice_id = :invoiceId AND c.tenant_id = :tenantId AND c.status <> :closed', {
        invoiceId,
        tenantId: getRequiredTenantId(),
        closed: CollectionCaseStatus.CLOSED,
      })
      .getOne();
  }

  async findByInvoiceId(invoiceId: string): Promise<CollectionCaseEntity[]> {
    return await this.repository.find({
      where: { invoiceId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'DESC' },
    });
  }

  async findPage(params: {
    statuses?: CollectionCaseStatus[];
    limit: number;
    offset: number;
    search?: string;
    userId?: string;
  }): Promise<{ items: CollectionCaseEntity[]; total: number }> {
    const qb = this.repository
      .createQueryBuilder('c')
      .leftJoin('billing_invoices', 'invoice', 'invoice.id = c.invoice_id')
      .where('c.tenant_id = :tenantId', { tenantId: getRequiredTenantId() });

    if (params.statuses?.length) {
      qb.andWhere('c.status IN (:...statuses)', { statuses: params.statuses });
    }

    if (params.userId) {
      qb.andWhere('c.user_id = :userId', { userId: params.userId });
    }

    applyCaseSearch(qb, 'c', 'invoice.invoice_number', params.search, ['c.number', 'c.agency_name', 'c.external_id']);

    const [items, total] = await qb
      .orderBy('c.handedOverAt', 'DESC')
      .take(params.limit)
      .skip(params.offset)
      .getManyAndCount();

    return { items, total };
  }

  async countByStatus(): Promise<Record<string, number>> {
    const rows: Array<{ status: string; total: string }> = await this.repository
      .createQueryBuilder('c')
      .select('c.status', 'status')
      .addSelect('COUNT(*)', 'total')
      .where('c.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .groupBy('c.status')
      .getRawMany();

    return Object.fromEntries(rows.map((row) => [row.status, Number(row.total)]));
  }

  create(dto: Partial<CollectionCaseEntity>): CollectionCaseEntity {
    return this.repository.create({ ...dto, tenantId: getRequiredTenantId() });
  }

  async save(entity: CollectionCaseEntity, manager?: EntityManager): Promise<CollectionCaseEntity> {
    return await (manager?.getRepository(CollectionCaseEntity) ?? this.repository).save(entity);
  }

  /** Case file / data keys (download and email attachment authorization). */
  async existsByStorageKey(storageKey: string): Promise<boolean> {
    return (
      (await this.repository
        .createQueryBuilder('c')
        .where('c.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
        .andWhere('(c.case_file_storage_key = :key OR c.case_data_storage_key = :key)', { key: storageKey })
        .getCount()) > 0
    );
  }

  async listEvents(caseId: string): Promise<CollectionCaseEventEntity[]> {
    return await this.events.find({
      where: { caseId, tenantId: getRequiredTenantId() },
      order: { occurredAt: 'ASC', createdAt: 'ASC' },
    });
  }

  async findEventByRef(caseId: string, externalRef: string, manager?: EntityManager) {
    return await (manager?.getRepository(CollectionCaseEventEntity) ?? this.events).findOne({
      where: { caseId, externalRef, tenantId: getRequiredTenantId() },
    });
  }

  async addEvent(dto: Partial<CollectionCaseEventEntity>, manager?: EntityManager): Promise<CollectionCaseEventEntity> {
    const repo = manager?.getRepository(CollectionCaseEventEntity) ?? this.events;

    return await repo.save(repo.create({ ...dto, tenantId: getRequiredTenantId() }));
  }

  async findEventById(id: string, manager?: EntityManager): Promise<CollectionCaseEventEntity | null> {
    return await (manager?.getRepository(CollectionCaseEventEntity) ?? this.events).findOne({ where: { id } });
  }
}

/** `DUN-{year}-{nnnnn}` (notices) and `COL-{year}-{nnnnn}` (collection cases) per number scope. */
@Injectable()
export class DunningNumberSequencesRepository {
  async next(
    kind: 'DUN' | 'COL',
    year: number,
    manager: EntityManager,
  ): Promise<{ number: string; numberScope: string }> {
    const scopeKey = resolveNumberScopeKey();
    const rows = await manager.query(
      `INSERT INTO billing_dunning_number_sequences (scope_key, kind, year, last_value)
       VALUES ($1, $2, $3, 1)
       ON CONFLICT (scope_key, kind, year)
       DO UPDATE SET last_value = billing_dunning_number_sequences.last_value + 1
       RETURNING last_value`,
      [scopeKey, kind, year],
    );
    const value = Number(rows?.[0]?.last_value);

    if (!Number.isFinite(value) || value < 1) {
      throw new Error(`Failed to allocate ${kind} number for scope ${scopeKey} year ${year}`);
    }

    return { number: `${kind}-${year}-${String(value).padStart(5, '0')}`, numberScope: scopeKey };
  }
}
