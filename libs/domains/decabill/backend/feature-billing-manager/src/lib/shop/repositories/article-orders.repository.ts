import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';

import { ArticleOrderStatus } from '../constants/shop.constants';
import { ArticleOrderLineEntity } from '../entities/article-order-line.entity';
import { ArticleOrderEntity } from '../entities/article-order.entity';

export interface ArticleOrderFilters {
  userId?: string;
  status?: ArticleOrderStatus;
  statuses?: ArticleOrderStatus[];
  search?: string;
}

@Injectable()
export class ArticleOrdersRepository {
  constructor(
    @InjectRepository(ArticleOrderEntity)
    private readonly repository: Repository<ArticleOrderEntity>,
    @InjectRepository(ArticleOrderLineEntity)
    private readonly lines: Repository<ArticleOrderLineEntity>,
  ) {}

  /** `userId` restricts to the customer's own orders (others are "not found"). */
  /** Order of the request tenant by its number (public withdrawal form), or null. */
  async findByNumber(orderNumber: string): Promise<ArticleOrderEntity | null> {
    return await this.repository.findOne({ where: { orderNumber, tenantId: getRequiredTenantId() } });
  }

  async findByIdOrThrow(id: string, userId?: string): Promise<ArticleOrderEntity> {
    const row = await this.repository.findOne({
      where: { id, tenantId: getRequiredTenantId(), ...(userId ? { userId } : {}) },
      relations: { lines: true },
    });

    if (!row) {
      throw new NotFoundException('Article order not found');
    }

    row.lines = [...(row.lines ?? [])].sort((a, b) => a.position - b.position);

    return row;
  }

  async findAll(
    limit: number,
    offset: number,
    filters: ArticleOrderFilters,
  ): Promise<{ items: ArticleOrderEntity[]; total: number }> {
    const qb = this.repository
      .createQueryBuilder('o')
      .where('o.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .orderBy('o.created_at', 'DESC')
      .addOrderBy('o.id', 'ASC');

    if (filters.userId) {
      qb.andWhere('o.user_id = :userId', { userId: filters.userId });
    }

    if (filters.status) {
      qb.andWhere('o.status = :status', { status: filters.status });
    }

    if (filters.statuses?.length) {
      qb.andWhere('o.status IN (:...statuses)', { statuses: filters.statuses });
    }

    const search = filters.search?.trim();

    if (search) {
      const term = `%${search.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;

      qb.andWhere(
        `(o.order_number ILIKE :term OR EXISTS (
            SELECT 1 FROM billing_article_order_lines l
             WHERE l.order_id = o.id AND (l.name ILIKE :term OR l.article_number ILIKE :term)
          ))`,
        { term },
      );
    }

    const [items, total] = await qb.take(limit).skip(offset).getManyAndCount();

    if (items.length > 0) {
      const lines = await this.lines.find({ where: { orderId: In(items.map((item) => item.id)) } });

      for (const item of items) {
        item.lines = lines.filter((line) => line.orderId === item.id).sort((a, b) => a.position - b.position);
      }
    }

    return { items, total };
  }

  async countByStatus(userId?: string): Promise<Map<ArticleOrderStatus, number>> {
    const rows: Array<{ status: ArticleOrderStatus; count: string }> = await this.repository.query(
      `
      SELECT status, COUNT(*) AS count
        FROM billing_article_orders
       WHERE tenant_id = $1 ${userId ? 'AND user_id = $2' : ''}
       GROUP BY status
      `,
      userId ? [getRequiredTenantId(), userId] : [getRequiredTenantId()],
    );

    return new Map(rows.map((row) => [row.status, Number(row.count)]));
  }

  /** Article orders placed in `from`–`to` (admin overview). */
  async countCreatedInPeriod(from: Date, to: Date): Promise<number> {
    const rows: Array<{ count: string }> = await this.repository.query(
      `SELECT COUNT(*) AS count FROM billing_article_orders WHERE tenant_id = $1 AND created_at >= $2 AND created_at <= $3`,
      [getRequiredTenantId(), from, to],
    );

    return Number(rows[0]?.count ?? 0);
  }

  /** Article orders plus plan subscriptions of the customer that wait for confirmation (they reserve stock). */
  async countUnconfirmedOrders(userId: string): Promise<number> {
    const rows: Array<{ count: string }> = await this.repository.query(
      `
      SELECT (
        (SELECT COUNT(*) FROM billing_article_orders o
          WHERE o.tenant_id = $1 AND o.user_id = $2 AND o.status = 'pending_confirmation')
        + (SELECT COUNT(*) FROM billing_subscriptions s
            JOIN billing_service_plans p ON p.id = s.plan_id
           WHERE p.tenant_id = $1 AND s.user_id = $2 AND s.status = 'pending_confirmation')
      ) AS count
      `,
      [getRequiredTenantId(), userId],
    );

    return Number(rows[0]?.count ?? 0);
  }

  /** Backordered orders of the tenant, oldest first (first come, first served). */
  async findBackorderedIds(limit = 100): Promise<string[]> {
    const rows = await this.repository.find({
      select: { id: true },
      where: { tenantId: getRequiredTenantId(), status: ArticleOrderStatus.BACKORDERED },
      order: { createdAt: 'ASC', id: 'ASC' },
      take: limit,
    });

    return rows.map((row) => row.id);
  }

  /**
   * Confirmed orders whose status sync was missed (it runs on request decisions and on shipping, a failure there is
   * only logged): nothing pending any more and either a line rejected or every line in a dispatched shipment.
   */
  async findUnsyncedConfirmedIds(limit = 100): Promise<string[]> {
    const rows: Array<{ id: string }> = await this.repository.query(
      `
      SELECT o.id
        FROM billing_article_orders o
       WHERE o.tenant_id = $1 AND o.status = 'confirmed'
         AND EXISTS (SELECT 1 FROM billing_inventory_withdrawal_requests r WHERE r.article_order_id = o.id)
         AND NOT EXISTS (
           SELECT 1 FROM billing_inventory_withdrawal_requests r WHERE r.article_order_id = o.id AND r.status = 'pending'
         )
         AND (
           EXISTS (
             SELECT 1 FROM billing_inventory_withdrawal_requests r
              WHERE r.article_order_id = o.id AND r.status = 'rejected'
           )
           OR NOT EXISTS (
             SELECT 1 FROM billing_inventory_withdrawal_requests r
               LEFT JOIN billing_shipments s ON s.id = r.shipment_id
              WHERE r.article_order_id = o.id AND (s.id IS NULL OR s.status = 'open')
           )
         )
       ORDER BY o.created_at ASC, o.id ASC
       LIMIT $2
      `,
      [getRequiredTenantId(), limit],
    );

    return rows.map((row) => row.id);
  }

  async insert(
    manager: EntityManager,
    order: Partial<ArticleOrderEntity>,
    lines: Array<Partial<ArticleOrderLineEntity>>,
  ): Promise<ArticleOrderEntity> {
    const saved = await manager
      .getRepository(ArticleOrderEntity)
      .save({ ...order, tenantId: getRequiredTenantId() } as ArticleOrderEntity);

    await manager
      .getRepository(ArticleOrderLineEntity)
      .save(lines.map((line) => ({ ...line, orderId: saved.id }) as ArticleOrderLineEntity));

    return saved;
  }

  /**
   * Atomic status transition: only rows still in one of `from` change. Returns false when another request already
   * moved the order on (no double confirmation / cancellation).
   */
  async transition(
    id: string,
    from: ArticleOrderStatus[],
    patch: Partial<ArticleOrderEntity> & { status: ArticleOrderStatus },
    manager?: EntityManager,
    /** Only while no invoice was issued (customer cancel: atomic with a confirmation issuing one). */
    options: { uninvoiced?: boolean } = {},
  ): Promise<boolean> {
    const qb = (manager ?? this.repository.manager)
      .createQueryBuilder()
      .update(ArticleOrderEntity)
      .set(patch)
      .where('id = :id AND tenant_id = :tenantId', { id, tenantId: getRequiredTenantId() })
      .andWhere('status IN (:...from)', { from });

    if (options.uninvoiced) {
      qb.andWhere('invoice_id IS NULL');
    }

    const result = await qb.execute();

    return (result.affected ?? 0) > 0;
  }

  async update(id: string, patch: Partial<ArticleOrderEntity>): Promise<void> {
    await this.repository.update({ id, tenantId: getRequiredTenantId() }, patch);
  }

  async setLineRequest(lineId: string, withdrawalRequestId: string): Promise<void> {
    await this.lines
      .createQueryBuilder()
      .update(ArticleOrderLineEntity)
      .set({ withdrawalRequestId })
      .where('id = :lineId', { lineId })
      .andWhere('order_id IN (SELECT id FROM billing_article_orders WHERE tenant_id = :tenantId)', {
        tenantId: getRequiredTenantId(),
      })
      .execute();
  }
}
