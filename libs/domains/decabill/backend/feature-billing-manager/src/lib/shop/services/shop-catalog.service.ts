import { CUSTOMER_CURRENCIES, type CustomerCurrenciesApi } from '@decabill/profiles-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { CatalogPriceTargetType } from '../../constants/catalog-price.constants';
import { servicePlanArticleMode, type ServicePlanEntity } from '../../entities/service-plan.entity';
import type { InventoryArticleImageEntity } from '../../inventory/entities/inventory-article-image.entity';
import { InventoryArticleEntity } from '../../inventory/entities/inventory-article.entity';
import { InventoryArticleImagesService } from '../../inventory/services/inventory-article-images.service';
import { toNumberOrNull } from '../../inventory/utils/inventory-query.utils';
import { CatalogPricesRepository } from '../../repositories/catalog-prices.repository';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';
import { CurrencyPricingService } from '../../services/currency-pricing.service';
import { OrderHandling, ShopStockStatus } from '../constants/shop.constants';
import type { ShopArticleResponseDto, ShopArticlesPageDto, ShopPlanArticlesResponseDto } from '../dto/shop.dto';

import { InventoryReservationService, type ArticleStockPosition } from './inventory-reservation.service';

const DEFAULT_PAGE_SIZE = 24;
const MAX_PAGE_SIZE = 100;

/**
 * Customer shop catalog: active shop articles with a sales price in the customer's billing currency, and the article
 * presentation of service plans. Exposes no stock quantities, purchase prices, costs or supplier data.
 */
@Injectable()
export class ShopCatalogService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly reservations: InventoryReservationService,
    private readonly images: InventoryArticleImagesService,
    private readonly catalogPrices: CatalogPricesRepository,
    private readonly currencyPricing: CurrencyPricingService,
    @Optional() @Inject(CUSTOMER_CURRENCIES) private readonly customerCurrency?: CustomerCurrenciesApi,
  ) {}

  async list(
    userId: string,
    params: { search?: string; limit?: number; offset?: number },
  ): Promise<ShopArticlesPageDto> {
    const limit = Math.min(Math.max(Math.trunc(params.limit ?? DEFAULT_PAGE_SIZE), 1), MAX_PAGE_SIZE);
    const offset = Math.max(Math.trunc(params.offset ?? 0), 0);
    const currency = await this.currencyOf(userId);
    const qb = this.sellableQuery()
      .orderBy('COALESCE(article.shop_title, article.name)', 'ASC')
      .addOrderBy('article.id', 'ASC');
    const search = params.search?.trim();

    if (search) {
      const term = `%${search.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;

      qb.andWhere(
        `(article.name ILIKE :term OR article.shop_title ILIKE :term OR article.article_number ILIKE :term OR article.manufacturer ILIKE :term)`,
        { term },
      );
    }

    const [rows, total] = await qb.take(limit).skip(offset).getManyAndCount();

    return { items: await this.present(rows, currency), total };
  }

  async get(userId: string, articleId: string): Promise<ShopArticleResponseDto> {
    const currency = await this.currencyOf(userId);
    const row = await this.sellableQuery().andWhere('article.id = :articleId', { articleId }).getOne();

    if (!row) {
      throw new NotFoundException('Article not found');
    }

    const [presented] = await this.present([row], currency);

    return presented!;
  }

  /**
   * Shop articles the customer may order right now with their unit price in the customer's billing currency
   * (validation and pricing of order lines). Articles without a price in that currency (no rate) are left out.
   */
  async sellableArticles(
    userId: string,
    articleIds: string[],
  ): Promise<{ currency: string; articles: Map<string, { article: InventoryArticleEntity; unitPriceNet: number }> }> {
    const currency = await this.currencyOf(userId);
    const articles = new Map<string, { article: InventoryArticleEntity; unitPriceNet: number }>();

    if (articleIds.length === 0) {
      return { currency, articles };
    }

    const rows = await this.sellableQuery()
      .andWhere('article.id IN (:...articleIds)', { articleIds: [...new Set(articleIds)] })
      .getMany();
    const prices = await this.pricesIn(rows, currency);

    for (const row of rows) {
      const price = prices.get(row.id);

      if (price !== null && price !== undefined) {
        articles.set(row.id, { article: row, unitPriceNet: price });
      }
    }

    return { currency, articles };
  }

  /** Article presentation of an active plan (for the plan order flow). */
  async planArticles(userId: string, planId: string): Promise<ShopPlanArticlesResponseDto> {
    const plan = await this.servicePlansRepository.findById(planId);

    if (!plan || !plan.isActive) {
      throw new NotFoundException('Service plan not found');
    }

    const entries = (plan.inventoryArticles ?? []).filter((entry) => entry.articleId && Number(entry.quantity) > 0);
    const rows = entries.length
      ? await this.dataSource.getRepository(InventoryArticleEntity).find({
          where: entries.map((entry) => ({ id: entry.articleId, tenantId: getRequiredTenantId() })),
        })
      : [];
    const byId = new Map(
      (await this.present(rows, await this.currencyOf(userId))).map((article) => [article.id, article]),
    );
    const articles = entries
      .filter((entry) => byId.has(entry.articleId))
      .map((entry) => ({
        mode: servicePlanArticleMode(entry),
        quantity: Number(entry.quantity),
        article: byId.get(entry.articleId)!,
      }));

    return {
      planId: plan.id,
      requiresDeliveryAddress: planShipsGoods(plan),
      stockStatus: articles.length
        ? await this.reservations.combinedStockStatus(
            articles.map((entry) => ({ articleId: entry.article.id, quantity: entry.quantity })),
          )
        : ShopStockStatus.IN_STOCK,
      orderHandling: plan.orderHandling ?? OrderHandling.INSTANT,
      articles,
    };
  }

  /**
   * Picture of an article the customer may see: a sellable shop article, or an article of an active plan. Anything
   * else is "not found" (no existence leak of internal articles).
   */
  async readImage(articleId: string, imageId: string): Promise<{ row: InventoryArticleImageEntity; buffer: Buffer }> {
    if (!(await this.isCustomerVisible(articleId))) {
      throw new NotFoundException('Picture not found');
    }

    return await this.images.read(articleId, imageId);
  }

  private async isCustomerVisible(articleId: string): Promise<boolean> {
    const rows: Array<{ visible: boolean }> = await this.dataSource.query(
      `
      SELECT (
        EXISTS (
          SELECT 1 FROM billing_inventory_articles a
           WHERE a.id = $1 AND a.tenant_id = $2 AND a.is_active = true AND a.shop_enabled = true
        )
        OR EXISTS (
          SELECT 1 FROM billing_service_plans p
           CROSS JOIN LATERAL jsonb_array_elements(COALESCE(p.inventory_articles, '[]'::jsonb)) e
           WHERE p.tenant_id = $2 AND p.is_active = true AND e ->> 'articleId' = $1::text
        )
      ) AS visible
      `,
      [articleId, getRequiredTenantId()],
    );

    return rows[0]?.visible === true;
  }

  private sellableQuery() {
    return this.dataSource
      .getRepository(InventoryArticleEntity)
      .createQueryBuilder('article')
      .where('article.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('article.is_active = true')
      .andWhere('article.shop_enabled = true')
      .andWhere('article.sales_price_net IS NOT NULL');
  }

  /** Customers see shop prices in their billing currency. */
  private async currencyOf(userId: string): Promise<string> {
    return normalizeCurrency(await this.customerCurrency?.resolve(userId));
  }

  /**
   * Sales prices in `currency`: the article's own price when it is priced in it, else an explicit price, else the
   * sales price converted at today's ECB cross rate. `null` when no rate exists (not purchasable right now).
   */
  async pricesIn(rows: InventoryArticleEntity[], currency: string): Promise<Map<string, number | null>> {
    const out = new Map<string, number | null>();
    const explicit = new Map(
      (
        await this.catalogPrices.findForTargets(
          CatalogPriceTargetType.INVENTORY_ARTICLE,
          rows.map((row) => row.id),
          currency,
        )
      ).map((price) => [price.targetId, Number(price.amount)]),
    );

    for (const row of rows) {
      const own = toNumberOrNull(row.salesPriceNet);

      if (own === null) {
        out.set(row.id, null);
      } else if (normalizeCurrency(row.currency) === currency) {
        out.set(row.id, own);
      } else if (explicit.has(row.id)) {
        out.set(row.id, explicit.get(row.id)!);
      } else {
        const converted = await this.currencyPricing
          .convert(own, row.currency, currency, CatalogPriceTargetType.INVENTORY_ARTICLE)
          .catch(() => null);

        out.set(row.id, converted?.amount ?? null);
      }
    }

    return out;
  }

  private async present(rows: InventoryArticleEntity[], currency: string): Promise<ShopArticleResponseDto[]> {
    const ids = rows.map((row) => row.id);
    const [positions, images, prices] = await Promise.all([
      this.reservations.positions(ids),
      this.images.rowsFor(ids),
      this.pricesIn(rows, currency),
    ]);

    return rows.map((row) =>
      toShopArticle(row, positions.get(row.id), images, this.reservations, {
        currency,
        priceNet: prices.get(row.id) ?? null,
      }),
    );
  }
}

/** The plan hands out goods (any article entry), so ordering it needs a delivery address. */
export function planShipsGoods(plan: Pick<ServicePlanEntity, 'inventoryArticles'>): boolean {
  return (plan.inventoryArticles ?? []).some((entry) => entry.articleId && Number(entry.quantity) > 0);
}

/** Short goods of a plan become a backorder only for instant plans with a service type (confirmation-first plans and plans without a service type cannot be backordered). */
export function planGoodsBackorderable(plan: Pick<ServicePlanEntity, 'serviceTypeId' | 'orderHandling'>): boolean {
  return plan.serviceTypeId !== null && plan.orderHandling !== OrderHandling.CONFIRMATION;
}

function toShopArticle(
  row: InventoryArticleEntity,
  position: ArticleStockPosition | undefined,
  images: InventoryArticleImageEntity[],
  reservations: InventoryReservationService,
  price: { currency: string; priceNet: number | null },
): ShopArticleResponseDto {
  return {
    id: row.id,
    articleNumber: row.articleNumber,
    title: row.shopTitle?.trim() || row.name,
    // Only the shop description: the internal article description may hold notes not meant for customers.
    description: row.shopDescription ?? null,
    unit: row.unit,
    ean: row.ean ?? null,
    manufacturer: row.manufacturer ?? null,
    manufacturerPartNumber: row.manufacturerPartNumber ?? null,
    weightKg: toNumberOrNull(row.weightKg),
    lengthCm: toNumberOrNull(row.lengthCm),
    widthCm: toNumberOrNull(row.widthCm),
    heightCm: toNumberOrNull(row.heightCm),
    highlights: row.shopHighlights ?? [],
    specifications: row.shopSpecifications ?? [],
    images: images
      .filter((image) => image.articleId === row.id)
      .map((image) => ({ id: image.id, altText: image.altText ?? null, contentType: image.contentType })),
    // In the customer's billing currency; null without a price there (no rate) or for articles not sold separately.
    priceNet: row.shopEnabled ? price.priceNet : null,
    currency: price.currency,
    taxCategory: row.taxCategory,
    maxQuantityPerOrder: toNumberOrNull(row.shopMaxQuantityPerOrder),
    orderHandling: row.orderHandling ?? OrderHandling.INSTANT,
    stockStatus: reservations.stockStatus(position, 1),
    availableQuantity: reservations.sellableQuantity(position),
    allowsBackorder: position?.allowBackorders === true,
    shopEnabled: row.shopEnabled === true && row.isActive === true,
  };
}
