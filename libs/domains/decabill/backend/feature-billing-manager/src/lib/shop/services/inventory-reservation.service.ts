import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { InventoryArticleEntity } from '../../inventory/entities/inventory-article.entity';
import { ShopStockStatus, SHOP_RESERVATION_LOCK_NAMESPACE } from '../constants/shop.constants';

/** Stock position of one article: on hand, reserved by open requests / unconfirmed orders, sellable above minimum. */
export interface ArticleStockPosition {
  articleId: string;
  onHand: number;
  reserved: number;
  /** on hand - reserved */
  available: number;
  minimumStock: number;
  allowBackorders: boolean;
}

export interface ArticleDemand {
  articleId: string;
  quantity: number;
}

export interface ArticleShortage extends ArticleStockPosition {
  requested: number;
  articleNumber: string;
  name: string;
}

/** How long an order waits for the tenant's reservation lock before giving up (503). */
const RESERVATION_LOCK_WAIT_MS = 15_000;
/** Quantities are numeric(14,3): compare in thousandths to avoid float drift. */
const toMilli = (value: number | string | null | undefined): number => Math.round(Number(value ?? 0) * 1000);
const fromMilli = (value: number): number => value / 1000;

/**
 * Stock reservations for the shop. Nothing is written here: pending withdrawal / lending requests, lines of article
 * orders that wait for confirmation and the plan articles of subscriptions that wait for confirmation reserve stock
 * implicitly. A product is orderable while `on hand - reserved - requested >= minimum stock` for every article.
 *
 * Checks that are followed by a reserving write run inside {@link withReservationLock} (per-tenant session advisory
 * lock on one connection), so two parallel orders cannot both take the last unit.
 */
@Injectable()
export class InventoryReservationService {
  private readonly logger = new Logger(InventoryReservationService.name);

  constructor(private readonly dataSource: DataSource) {}

  /**
   * Runs `fn` while holding the tenant's reservation lock. The lock is a session lock on a dedicated connection (the
   * work inside may use other connections and its own transactions); it is always released.
   *
   * Waiting never holds a pooled connection: the lock is tried (`pg_try_advisory_lock`) and the connection returned
   * between attempts, so concurrent orders cannot starve the lock holder of connections. Gives up with 503 after
   * {@link RESERVATION_LOCK_WAIT_MS}.
   */
  async withReservationLock<T>(fn: () => Promise<T>): Promise<T> {
    const key = `${SHOP_RESERVATION_LOCK_NAMESPACE}:${getRequiredTenantId()}`;
    const deadline = Date.now() + RESERVATION_LOCK_WAIT_MS;
    let attempt = 0;

    for (;;) {
      const runner = this.dataSource.createQueryRunner();

      await runner.connect();

      let acquired = false;

      try {
        const rows: Array<{ locked: boolean }> = await runner.query(
          'SELECT pg_try_advisory_lock(hashtext($1)) AS locked',
          [key],
        );

        acquired = rows?.[0]?.locked === true;

        if (acquired) {
          try {
            return await fn();
          } finally {
            await runner.query('SELECT pg_advisory_unlock(hashtext($1))', [key]).catch((error: Error) => {
              this.logger.error(`Releasing the reservation lock failed: ${error.message}`);
            });
          }
        }
      } finally {
        await runner.release();
      }

      if (Date.now() >= deadline) {
        throw new ServiceUnavailableException('Stock is being reserved by other orders; please try again');
      }

      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, Math.min(25 * attempt, 200)));
    }
  }

  /** Stock positions of the given articles of the current tenant (unknown ids are omitted). */
  async positions(articleIds: string[]): Promise<Map<string, ArticleStockPosition>> {
    const ids = [...new Set(articleIds.filter(Boolean))];
    const result = new Map<string, ArticleStockPosition>();

    if (ids.length === 0) {
      return result;
    }

    const tenantId = getRequiredTenantId();
    const rows: Array<{
      id: string;
      minimum_stock: string | null;
      allow_backorders: boolean;
      on_hand: string;
      reserved: string;
    }> = await this.dataSource.query(
      `
      SELECT a.id,
             a.minimum_stock,
             a.allow_backorders,
             COALESCE((SELECT SUM(s.quantity) FROM billing_inventory_stock s WHERE s.article_id = a.id), 0) AS on_hand,
             COALESCE((
               SELECT SUM(x.quantity) FROM (
                 SELECT r.quantity
                   FROM billing_inventory_withdrawal_requests r
                  WHERE r.tenant_id = $1 AND r.status = 'pending' AND r.article_id = a.id
                 UNION ALL
                 SELECT l.quantity
                   FROM billing_article_order_lines l
                   JOIN billing_article_orders o ON o.id = l.order_id
                  WHERE o.tenant_id = $1 AND o.status = 'pending_confirmation' AND l.article_id = a.id
                    -- A confirmation that failed part-way left this line's request pending: counted there, not twice.
                    AND NOT EXISTS (
                      SELECT 1 FROM billing_inventory_withdrawal_requests lr
                       WHERE lr.source_ref = 'order-line:' || l.id::text AND lr.status = 'pending'
                    )
                 UNION ALL
                 SELECT (e ->> 'quantity')::numeric
                   FROM billing_subscriptions sub
                   JOIN billing_service_plans p ON p.id = sub.plan_id
                   CROSS JOIN LATERAL jsonb_array_elements(COALESCE(p.inventory_articles, '[]'::jsonb)) e
                  WHERE p.tenant_id = $1 AND sub.status = 'pending_confirmation' AND e ->> 'articleId' = a.id::text
               ) x
             ), 0) AS reserved
        FROM billing_inventory_articles a
       WHERE a.tenant_id = $1 AND a.id = ANY($2::uuid[])
      `,
      [tenantId, ids],
    );

    for (const row of rows) {
      const onHand = toMilli(row.on_hand);
      const reserved = toMilli(row.reserved);

      result.set(row.id, {
        articleId: row.id,
        onHand: fromMilli(onHand),
        reserved: fromMilli(reserved),
        available: fromMilli(onHand - reserved),
        minimumStock: fromMilli(toMilli(row.minimum_stock)),
        allowBackorders: row.allow_backorders === true,
      });
    }

    return result;
  }

  /**
   * Articles that cannot serve the demand (`available - requested < minimum stock`). Demands of the same article are
   * summed. An article that no longer exists counts as short without backorders.
   */
  async shortages(demands: ArticleDemand[]): Promise<ArticleShortage[]> {
    const requested = new Map<string, number>();

    for (const demand of demands) {
      if (!demand.articleId || !(Number(demand.quantity) > 0)) {
        continue;
      }

      requested.set(demand.articleId, (requested.get(demand.articleId) ?? 0) + toMilli(demand.quantity));
    }

    if (requested.size === 0) {
      return [];
    }

    const ids = [...requested.keys()];
    const positions = await this.positions(ids);
    const articles = new Map(
      (
        await this.dataSource
          .getRepository(InventoryArticleEntity)
          .createQueryBuilder('article')
          .select(['article.id', 'article.articleNumber', 'article.name'])
          .where('article.id IN (:...ids)', { ids })
          .andWhere('article.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
          .getMany()
      ).map((article) => [article.id, article]),
    );
    const shortages: ArticleShortage[] = [];

    for (const [articleId, requestedMilli] of requested) {
      const position = positions.get(articleId);
      const article = articles.get(articleId);

      if (!position || !article) {
        shortages.push({
          articleId,
          onHand: 0,
          reserved: 0,
          available: 0,
          minimumStock: 0,
          allowBackorders: false,
          requested: fromMilli(requestedMilli),
          articleNumber: article?.articleNumber ?? '',
          name: article?.name ?? '',
        });
        continue;
      }

      if (toMilli(position.available) - requestedMilli < toMilli(position.minimumStock)) {
        shortages.push({
          ...position,
          requested: fromMilli(requestedMilli),
          articleNumber: article.articleNumber,
          name: article.name,
        });
      }
    }

    return shortages;
  }

  /**
   * Quantity a customer can buy from stock right now: available (on hand minus reservations) above the minimum stock,
   * never negative. Shown in the shop; larger quantities are a backorder (if allowed) or rejected.
   */
  sellableQuantity(position: ArticleStockPosition | undefined): number {
    if (!position) {
      return 0;
    }

    return Math.max(0, toMilli(position.available) - toMilli(position.minimumStock)) / 1000;
  }

  /** Customer-facing status for ordering `quantity` units. */
  stockStatus(position: ArticleStockPosition | undefined, quantity = 1): ShopStockStatus {
    if (position && toMilli(position.available) - toMilli(quantity) >= toMilli(position.minimumStock)) {
      return ShopStockStatus.IN_STOCK;
    }

    return position?.allowBackorders ? ShopStockStatus.BACKORDER : ShopStockStatus.OUT_OF_STOCK;
  }

  /** Worst status over several article demands (plans with several articles). */
  async combinedStockStatus(demands: ArticleDemand[]): Promise<ShopStockStatus> {
    const positions = await this.positions(demands.map((demand) => demand.articleId));
    let status = ShopStockStatus.IN_STOCK;

    for (const demand of demands) {
      const next = this.stockStatus(positions.get(demand.articleId), demand.quantity);

      if (next === ShopStockStatus.OUT_OF_STOCK) {
        return next;
      }

      if (next === ShopStockStatus.BACKORDER) {
        status = next;
      }
    }

    return status;
  }
}

/** Human-readable shortage message (customer-safe: names, no quantities). */
export function describeShortages(shortages: ArticleShortage[]): string {
  const names = shortages.map((shortage) => shortage.name || shortage.articleNumber).filter(Boolean);

  return names.length > 0 ? `Not enough stock: ${names.join(', ')}` : 'Not enough stock';
}
