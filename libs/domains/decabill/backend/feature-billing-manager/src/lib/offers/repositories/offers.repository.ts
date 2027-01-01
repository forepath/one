import { applyUserTenantFilter, getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { UserEntity } from '@forepath/identity/backend';
import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';

import type { FxUnconverted } from '../../accounting/services/accounting-fx.service';
import { DocumentDeliveryChannel } from '../../constants/document-delivery.constants';
import { hydrateEntitiesBySearchIds } from '../../search/billing-search-hydrate.util';
import { applyBillingSearchIlike } from '../../search/billing-search-ilike.util';
import { BillingSearchIndexService } from '../../search/billing-search-index.service';
import type { CustomerReferenceSnapshot } from '../../utils/customer-reference.utils';
import { fxConvertSql, FX_TARGET_PARAM, toUnconverted } from '../../utils/fx-report.util';
import { OfferStatus, HISTORY_OFFER_STATUSES, PENDING_OFFER_STATUSES } from '../constants/offer-status.constants';
import { OfferEntity } from '../entities/offer.entity';

export interface AdminOfferListParams {
  limit: number;
  offset: number;
  search?: string;
  userId?: string;
}

export interface CustomerOfferListParams {
  limit?: number;
  offset?: number;
  search?: string;
}

export interface OfferListPage {
  items: OfferEntity[];
  total: number;
}

/** Most index hits a customer offer search considers (the page is cut in SQL afterwards). */
const CUSTOMER_OFFER_SEARCH_ID_CAP = 1000;

@Injectable()
export class OffersRepository {
  constructor(
    @InjectRepository(OfferEntity)
    private readonly repository: Repository<OfferEntity>,
    @Optional() private readonly billingSearchIndexService?: BillingSearchIndexService,
  ) {}

  async findByIdOrThrow(id: string, withLines = false): Promise<OfferEntity> {
    const qb = this.repository
      .createQueryBuilder('offer')
      .innerJoin('users', 'user', 'user.id = offer.user_id')
      .where('offer.id = :id', { id });

    applyUserTenantFilter(qb, 'user');

    if (withLines) {
      qb.leftJoinAndSelect('offer.lineItems', 'lineItems').orderBy('lineItems.position', 'ASC');
    }

    const entity = await qb.getOne();

    if (!entity) {
      throw new NotFoundException(`Offer with ID ${id} not found`);
    }

    return entity;
  }

  /**
   * Email attachment authorization: the storage key is the PDF of a (non-draft) offer of the current tenant. Drafts
   * have no document; another tenant's key never matches.
   */
  async existsAuthorizedByPdfStorageKey(storageKey: string): Promise<boolean> {
    const qb = this.repository
      .createQueryBuilder('offer')
      .innerJoin('users', 'user', 'user.id = offer.user_id')
      .where('offer.pdf_storage_key = :storageKey', { storageKey })
      .andWhere('offer.status <> :draft', { draft: OfferStatus.DRAFT });

    applyUserTenantFilter(qb, 'user');

    return (await qb.getCount()) > 0;
  }

  /**
   * Email attachment authorization: the storage key is the order confirmation of an accepted offer of the current
   * tenant; another tenant's key never matches.
   */
  async existsAuthorizedByConfirmationPdfStorageKey(storageKey: string): Promise<boolean> {
    const qb = this.repository
      .createQueryBuilder('offer')
      .innerJoin('users', 'user', 'user.id = offer.user_id')
      .where('offer.confirmation_pdf_storage_key = :storageKey', { storageKey })
      .andWhere('offer.status = :accepted', { accepted: OfferStatus.ACCEPTED });

    applyUserTenantFilter(qb, 'user');

    return (await qb.getCount()) > 0;
  }

  async create(data: Partial<OfferEntity>): Promise<OfferEntity> {
    const entity = this.repository.create(data);

    return await this.repository.save(entity);
  }

  async update(id: string, data: Partial<OfferEntity>): Promise<OfferEntity> {
    await this.findByIdOrThrow(id);
    await this.repository.update(id, data);

    return await this.findByIdOrThrow(id, true);
  }

  /**
   * Atomically marks an archived offer as sent, only while it is still archived and unsent: concurrent send requests
   * (or a send racing a revoke) cannot both win. Resolves `false` when the offer changed in between. Call after a
   * tenant-scoped lookup (`findByIdOrThrow`); the update itself matches the id.
   */
  async claimSent(
    id: string,
    at: Date,
    via: DocumentDeliveryChannel = DocumentDeliveryChannel.EMAIL,
  ): Promise<boolean> {
    const result = await this.repository.update(
      { id, status: OfferStatus.ARCHIVED, sentAt: IsNull() },
      { sentAt: at, sentVia: via },
    );

    return (result.affected ?? 0) === 1;
  }

  /**
   * Atomically moves an archived offer into the customer's answer (accepted / declined), only while it is still
   * archived: a customer and an admin answering at the same time (or a double click) cannot both win, so the offer is
   * fulfilled once. Resolves `false` when the offer changed in between. Call after a tenant-scoped lookup.
   */
  async claimResponse(
    id: string,
    data: Pick<OfferEntity, 'status'> &
      Partial<Pick<OfferEntity, 'acceptedAt' | 'acceptedByAdmin' | 'declinedAt'>> &
      CustomerReferenceSnapshot,
  ): Promise<boolean> {
    const result = await this.repository.update({ id, status: OfferStatus.ARCHIVED }, data);

    return (result.affected ?? 0) === 1;
  }

  /**
   * Undoes `claimSent` when the offer could not be delivered (no email queued, letter rejected), so it can be sent
   * again. Only releases the claim made at `at`; a later delivery is kept.
   */
  async releaseSent(id: string, at: Date): Promise<boolean> {
    const result = await this.repository.update({ id, sentAt: at }, { sentAt: null, sentVia: null });

    return (result.affected ?? 0) === 1;
  }

  /**
   * Atomically marks the order confirmation of an accepted offer as sent, only while it is still unsent (a second send
   * request or a racing retry cannot both win). Call after a tenant-scoped lookup.
   */
  async claimConfirmationSent(
    id: string,
    at: Date,
    via: DocumentDeliveryChannel = DocumentDeliveryChannel.EMAIL,
  ): Promise<boolean> {
    const result = await this.repository.update(
      { id, status: OfferStatus.ACCEPTED, confirmationSentAt: IsNull() },
      { confirmationSentAt: at, confirmationSentVia: via },
    );

    return (result.affected ?? 0) === 1;
  }

  /** Undoes `claimConfirmationSent` (only the claim made at `at`). */
  async releaseConfirmationSent(id: string, at: Date): Promise<boolean> {
    const result = await this.repository.update(
      { id, confirmationSentAt: at },
      { confirmationSentAt: null, confirmationSentVia: null },
    );

    return (result.affected ?? 0) === 1;
  }

  async delete(id: string): Promise<void> {
    await this.findByIdOrThrow(id);
    await this.repository.delete(id);
  }

  async findAllForAdmin(params: AdminOfferListParams): Promise<{ items: OfferEntity[]; total: number }> {
    if (params.search?.trim() && this.billingSearchIndexService) {
      const lookup = await this.billingSearchIndexService.searchIds('offers', params.search.trim(), {
        tenantId: getRequiredTenantId(),
        limit: params.limit,
        offset: params.offset,
        extraFilters: params.userId ? { userId: params.userId } : undefined,
      });
      const hydrated = await hydrateEntitiesBySearchIds(this.repository, lookup);

      if (hydrated) {
        return hydrated;
      }
    }

    const qb = this.repository.createQueryBuilder('offer').leftJoin(UserEntity, 'user', 'user.id = offer.user_id');

    applyUserTenantFilter(qb, 'user');

    if (params.userId) {
      qb.andWhere('offer.userId = :userId', { userId: params.userId });
    }

    if (params.search?.trim()) {
      applyBillingSearchIlike(qb, 'offers', 'offer', params.search, {
        userEmail: 'user.email',
      });
    }

    const total = await qb.getCount();
    const items = await qb.orderBy('offer.createdAt', 'DESC').take(params.limit).skip(params.offset).getMany();

    return { items, total };
  }

  /** One page of the customer's pending offers (newest first) with the total; always scoped to `userId`. */
  async findPendingByUserId(userId: string, params: CustomerOfferListParams = {}): Promise<OfferListPage> {
    return await this.findByUserIdAndStatuses(userId, PENDING_OFFER_STATUSES, params, (qb) => {
      qb.andWhere('(offer.expires_at IS NULL OR offer.expires_at > NOW())');
    });
  }

  /** One page of the customer's offer history (newest first) with the total; always scoped to `userId`. */
  async findHistoryByUserId(userId: string, params: CustomerOfferListParams = {}): Promise<OfferListPage> {
    return await this.findByUserIdAndStatuses(userId, HISTORY_OFFER_STATUSES, params);
  }

  private async findByUserIdAndStatuses(
    userId: string,
    statuses: OfferStatus[],
    params: CustomerOfferListParams,
    extra?: (qb: ReturnType<Repository<OfferEntity>['createQueryBuilder']>) => void,
  ): Promise<OfferListPage> {
    const trimmedSearch = params.search?.trim();
    const page = async (qb: ReturnType<Repository<OfferEntity>['createQueryBuilder']>): Promise<OfferListPage> => {
      const total = await qb.getCount();

      qb.orderBy('offer.createdAt', 'DESC');

      if (params.limit !== undefined) qb.take(params.limit);

      if (params.offset) qb.skip(params.offset);

      return { items: await qb.getMany(), total };
    };

    if (trimmedSearch && this.billingSearchIndexService) {
      // The index matches the text; the page (and the expiry rule) is applied in SQL on the matching ids.
      const lookup = await this.billingSearchIndexService.searchIds('offers', trimmedSearch, {
        tenantId: getRequiredTenantId(),
        limit: CUSTOMER_OFFER_SEARCH_ID_CAP,
        offset: 0,
        extraFilters: { userId, status: statuses },
      });

      if (lookup) {
        const qb = this.repository
          .createQueryBuilder('offer')
          .innerJoin('users', 'user', 'user.id = offer.user_id')
          .where('offer.id IN (:...ids)', {
            ids: lookup.ids.length ? lookup.ids : ['00000000-0000-0000-0000-000000000000'],
          })
          .andWhere('offer.user_id = :userId', { userId })
          .andWhere('offer.status IN (:...statuses)', { statuses });

        applyUserTenantFilter(qb, 'user');
        extra?.(qb);

        return await page(qb);
      }
    }

    const qb = this.repository
      .createQueryBuilder('offer')
      .innerJoin('users', 'user', 'user.id = offer.user_id')
      .where('offer.user_id = :userId', { userId })
      .andWhere('offer.status IN (:...statuses)', { statuses });

    applyUserTenantFilter(qb, 'user');
    extra?.(qb);

    if (trimmedSearch) {
      applyBillingSearchIlike(qb, 'offers', 'offer', trimmedSearch);
    }

    return await page(qb);
  }

  async countByUserAndStatus(userId: string, statuses: OfferStatus[]): Promise<number> {
    const qb = this.repository
      .createQueryBuilder('offer')
      .innerJoin('users', 'user', 'user.id = offer.user_id')
      .where('offer.user_id = :userId', { userId })
      .andWhere('offer.status IN (:...statuses)', { statuses });

    applyUserTenantFilter(qb, 'user');

    return await qb.getCount();
  }

  async countPendingForUser(userId: string): Promise<number> {
    const qb = this.repository
      .createQueryBuilder('offer')
      .innerJoin('users', 'user', 'user.id = offer.user_id')
      .where('offer.user_id = :userId', { userId })
      .andWhere('offer.status = :status', { status: OfferStatus.ARCHIVED })
      .andWhere('(offer.expires_at IS NULL OR offer.expires_at > NOW())');

    applyUserTenantFilter(qb, 'user');

    return await qb.getCount();
  }

  async countByStatus(status: OfferStatus, userId?: string): Promise<number> {
    const qb = this.repository
      .createQueryBuilder('offer')
      .innerJoin('users', 'user', 'user.id = offer.user_id')
      .where('offer.status = :status', { status });

    applyUserTenantFilter(qb, 'user');

    if (userId) {
      qb.andWhere('offer.user_id = :userId', { userId });
    }

    return await qb.getCount();
  }

  /** Offers of the current tenant per status (one query; OTEL gauges). */
  async countGroupedByStatus(): Promise<Record<string, number>> {
    const qb = this.repository
      .createQueryBuilder('offer')
      .innerJoin('users', 'user', 'user.id = offer.user_id')
      .select('offer.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('offer.status');

    applyUserTenantFilter(qb, 'user');

    const rows = await qb.getRawMany<{ status: string; count: string }>();

    return Object.fromEntries(rows.map((row) => [row.status, Number(row.count)]));
  }

  /**
   * Gross of the offers in `status`, converted into `currency`: accepted offers at their `accepted_at`, every other
   * status (pending = sent/archived) at today's rate. Gross without a rate is left out and listed per currency.
   */
  async sumGrossByStatus(
    status: OfferStatus,
    currency: string,
    userId?: string,
  ): Promise<{ total: number; unconverted: FxUnconverted[] }> {
    const date =
      status === OfferStatus.ACCEPTED ? 'COALESCE(CAST(offer.accepted_at AS date), CURRENT_DATE)' : 'CURRENT_DATE';
    const converted = fxConvertSql('offer.total_gross', 'offer.currency', date);
    const qb = this.repository
      .createQueryBuilder('offer')
      .innerJoin('users', 'user', 'user.id = offer.user_id')
      .where('offer.status = :status', { status })
      .setParameter(FX_TARGET_PARAM, currency.trim().toUpperCase());

    applyUserTenantFilter(qb, 'user');

    if (userId) {
      qb.andWhere('offer.user_id = :userId', { userId });
    }

    const unconverted = await qb
      .clone()
      .select('UPPER(offer.currency)', 'currency')
      .addSelect('COALESCE(SUM(offer.total_gross), 0)', 'amount')
      .andWhere(`${converted} IS NULL`)
      .groupBy('UPPER(offer.currency)')
      .getRawMany<{ currency: string; amount: string }>();
    const row = await qb.select(`COALESCE(SUM(${converted}), 0)`, 'total').getRawOne<{ total: string }>();

    return { total: Number(row?.total ?? 0), unconverted: toUnconverted(unconverted) };
  }

  async countByTimestampField(params: {
    field: 'accepted_at' | 'declined_at' | 'expired_at' | 'revoked_at' | 'archived_at';
    from: Date;
    to: Date;
    userId?: string;
  }): Promise<number> {
    const qb = this.repository
      .createQueryBuilder('offer')
      .innerJoin('users', 'user', 'user.id = offer.user_id')
      .where(`offer.${params.field} IS NOT NULL`)
      .andWhere(`offer.${params.field} >= :from`, { from: params.from })
      .andWhere(`offer.${params.field} <= :to`, { to: params.to });

    applyUserTenantFilter(qb, 'user');

    if (params.userId) {
      qb.andWhere('offer.user_id = :userId', { userId: params.userId });
    }

    return await qb.getCount();
  }

  async countTransitionSeries(params: {
    field: 'archived_at' | 'accepted_at' | 'declined_at';
    from: Date;
    to: Date;
    groupBy: 'day' | 'month';
    userId?: string;
  }): Promise<Array<{ period: string; count: number }>> {
    const periodExpr =
      params.groupBy === 'month'
        ? `to_char(date_trunc('month', offer.${params.field}), 'YYYY-MM-01')`
        : `to_char(offer.${params.field}, 'YYYY-MM-DD')`;
    const qb = this.repository
      .createQueryBuilder('offer')
      .innerJoin('users', 'user', 'user.id = offer.user_id')
      .select(periodExpr, 'period')
      .addSelect('COUNT(*)', 'count')
      .where(`offer.${params.field} IS NOT NULL`)
      .andWhere(`offer.${params.field} >= :from`, { from: params.from })
      .andWhere(`offer.${params.field} <= :to`, { to: params.to });

    applyUserTenantFilter(qb, 'user');

    if (params.userId) {
      qb.andWhere('offer.user_id = :userId', { userId: params.userId });
    }

    qb.groupBy('period').orderBy('period', 'ASC');

    const rows = await qb.getRawMany<{ period: string; count: string }>();

    return rows.map((row) => ({ period: row.period, count: Number(row.count ?? 0) }));
  }

  async findArchivedExpired(before: Date): Promise<OfferEntity[]> {
    const qb = this.repository
      .createQueryBuilder('offer')
      .innerJoin('users', 'user', 'user.id = offer.user_id')
      .where('offer.status = :status', { status: OfferStatus.ARCHIVED })
      .andWhere('offer.expires_at IS NOT NULL')
      .andWhere('offer.expires_at <= :before', { before });

    applyUserTenantFilter(qb, 'user');

    return await qb.getMany();
  }
}
