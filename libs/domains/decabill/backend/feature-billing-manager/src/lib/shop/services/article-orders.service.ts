import { UsersRepository } from '@forepath/identity/backend';
import type { OutputLanguage } from '@forepath/shared/backend';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  Optional,
  type OnModuleInit,
} from '@nestjs/common';
import { DataSource } from 'typeorm';

import { InvoiceStatus } from '../../constants/invoice-status.constants';
import { TaxCategory } from '../../constants/tax-category.constants';
import { InventoryWithdrawalRequestStatus } from '../../inventory/constants/inventory.constants';
import type { InventoryArticleEntity } from '../../inventory/entities/inventory-article.entity';
import { InventoryNumberSequencesRepository } from '../../inventory/repositories/inventory-number-sequences.repository';
import { InventoryWithdrawalRequestsService } from '../../inventory/services/inventory-withdrawal-requests.service';
import type { BillingNotificationEventType } from '../../notifications/billing-notification.events';
import { toArticleOrderWebhookPayload } from '../../notifications/billing-notification.payloads';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { BillingOutputLanguageService } from '../../services/billing-output-language.service';
import { CustomerProfilesService } from '../../services/customer-profiles.service';
import { InvoiceIssuanceService } from '../../services/invoice-issuance.service';
import { InvoiceTaxContextService } from '../../services/invoice-tax-context.service';
import { InvoiceService } from '../../services/invoice.service';
import {
  PromotionApplicationService,
  type RedemptionUpdateRollback,
} from '../../services/promotion-application.service';
import { PromotionRedemptionService } from '../../services/promotion-redemption.service';
import { TaxCalculationService, type LineItemInput } from '../../services/tax-calculation.service';
import { DISPATCHED_SHIPMENT_STATUSES, ShipmentStatus } from '../../shipments/constants/shipment.constants';
import { ShipmentsRepository } from '../../shipments/repositories/shipments.repository';
import { SHIPPING_LINE_KIND } from '../../shipping/constants/shipping.constants';
import { ShippingQuoteService } from '../../shipping/services/shipping-quote.service';
import { goodsWeightKg, splitShippingByTaxCategory } from '../../shipping/utils/shipping-split.util';
import {
  customerReferencesFromPayload,
  pickCustomerReferences,
  toCustomerReferencesPayload,
} from '../../utils/customer-reference.utils';
import { customerLineLanguage, lineText } from '../../utils/line-text.util';
import {
  ARTICLE_ORDER_AWAITING_DISPATCH_STATUSES,
  ARTICLE_ORDER_CANCELLABLE_STATUSES,
  ARTICLE_ORDER_NUMBER_PREFIX,
  ArticleOrderStatus,
  OrderHandling,
  UNCONFIRMED_ORDERS_MAX_PER_USER,
} from '../constants/shop.constants';
import type {
  ArticleOrderPreviewDto,
  ArticleOrderResponseDto,
  ArticleOrdersPageDto,
  ArticleOrdersSummaryDto,
  CreateArticleOrderDto,
  ListAdminArticleOrdersQueryDto,
  ListArticleOrdersQueryDto,
  PreviewArticleOrderDto,
} from '../dto/shop.dto';
import type { ArticleOrderLineEntity } from '../entities/article-order-line.entity';
import type { ArticleOrderEntity } from '../entities/article-order.entity';
import { ArticleOrdersRepository, type ArticleOrderFilters } from '../repositories/article-orders.repository';
import { evaluateArticleOrderWithdrawal } from '../utils/article-order-withdrawal.util';

import { DeliveryAddressesService } from './delivery-addresses.service';
import { describeShortages, InventoryReservationService } from './inventory-reservation.service';
import { ShopCatalogService } from './shop-catalog.service';

const toMilli = (value: number | string) => Math.round(Number(value) * 1000);
/** Statuses that still need an administrator or the backorder job (summary counters). */
const OPEN_STATUSES: readonly ArticleOrderStatus[] = [
  ArticleOrderStatus.PENDING_CONFIRMATION,
  ArticleOrderStatus.BACKORDERED,
  ArticleOrderStatus.CONFIRMED,
];

/**
 * Article orders of the shop.
 *
 * Placing an order validates the lines (sellable shop articles in the customer's currency, quantity limits) and checks
 * stock under the tenant's reservation lock:
 * - enough stock: the order is stored as `pending_confirmation` (its lines reserve stock); without articles that need
 *   confirmation it is confirmed right away (invoice issued, one withdrawal request per line);
 * - short and every short article allows backorders (and the customer agreed): `backordered`, retried by the
 *   backorder job first come, first served;
 * - otherwise 409.
 *
 * Promotion codes (checkout) are redeemed for the new order before it is confirmed and discount only the lines of the
 * articles they cover, on the order's invoice. The order's `totalNet` stays the undiscounted net of its lines; the
 * invoice carries the discount lines.
 */
@Injectable()
export class ArticleOrdersService implements OnModuleInit {
  private readonly logger = new Logger(ArticleOrdersService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly ordersRepository: ArticleOrdersRepository,
    private readonly catalog: ShopCatalogService,
    private readonly reservations: InventoryReservationService,
    private readonly deliveryAddresses: DeliveryAddressesService,
    private readonly withdrawalRequests: InventoryWithdrawalRequestsService,
    private readonly invoiceService: InvoiceService,
    private readonly invoiceIssuance: InvoiceIssuanceService,
    private readonly customerProfiles: CustomerProfilesService,
    private readonly numberSequences: InventoryNumberSequencesRepository,
    private readonly usersRepository: UsersRepository,
    private readonly notifications: BillingNotificationPublisher,
    private readonly auditLog: BillingAuditLogService,
    private readonly taxCalculation: TaxCalculationService,
    private readonly taxContext: InvoiceTaxContextService,
    @Optional() private readonly shipments?: ShipmentsRepository,
    @Optional() private readonly promotionRedemptions?: PromotionRedemptionService,
    @Optional() private readonly promotionApplications?: PromotionApplicationService,
    @Optional() private readonly shippingQuotes?: ShippingQuoteService,
    @Optional() private readonly languages?: BillingOutputLanguageService,
  ) {}

  onModuleInit(): void {
    this.withdrawalRequests.onDecided(async (request) => {
      if (request.articleOrderId) {
        await this.syncFulfilment(request.articleOrderId);
      }
    });
  }

  // ---- Customer ----

  async place(userId: string, dto: CreateArticleOrderDto): Promise<ArticleOrderResponseDto> {
    return (await this.placeWithPromotions(userId, dto, [])).order;
  }

  /**
   * Places an order and redeems promotion codes for it (checkout). Each code covers the given articles of the order
   * (only eligible ones are kept). Codes are redeemed right after the order exists and before the instant confirmation
   * (which issues the invoice); backordered orders keep theirs until the backorder is fulfilled and invoiced. A code
   * that can no longer be redeemed (limit reached in the meantime, deactivated) does not fail the order: it is
   * returned in `lostPromotionCodes` and the order is placed without that discount.
   */
  async placeWithPromotions(
    userId: string,
    dto: CreateArticleOrderDto,
    promotions: Array<{ code: string; articleIds: string[] }>,
  ): Promise<{ order: ArticleOrderResponseDto; lostPromotionCodes: string[] }> {
    if (!this.customerProfiles.isProfileComplete(await this.customerProfiles.getByUserId(userId))) {
      throw new BadRequestException('A complete billing profile is required to order');
    }

    const deliveryAddress = await this.deliveryAddresses.resolveForOrder(userId, dto.deliveryAddressId);

    // Fast fail before pricing; checked again under the lock, where the count and the insert are atomic.
    await this.assertBelowUnconfirmedCap(userId);

    const { currency, articles, lines } = await this.priceLines(userId, dto.lines);
    const totalNet = lines.reduce((sum, line) => sum + Number(line.quantity) * Number(line.unitPriceNet), 0);
    // Shipping to the order's destination (frozen on the order, charged on its invoice); undeliverable goods fail here.
    const shippingNet = await this.quoteShipping(currency, deliveryAddress?.country, lines, articles, totalNet);
    const needsConfirmation = dto.lines.some(
      (line) => articles.get(line.articleId)!.article.orderHandling === OrderHandling.CONFIRMATION,
    );
    const order = await this.reservations.withReservationLock(async () => {
      await this.assertBelowUnconfirmedCap(userId);

      const shortages = await this.reservations.shortages(dto.lines);
      let status = ArticleOrderStatus.PENDING_CONFIRMATION;
      let backorderReason: string | null = null;

      if (shortages.length > 0) {
        if (dto.autoBackorder !== true || shortages.some((shortage) => !shortage.allowBackorders)) {
          throw new ConflictException(describeShortages(shortages));
        }

        status = ArticleOrderStatus.BACKORDERED;
        backorderReason = describeShortages(shortages);
      }

      return await this.dataSource.transaction(async (manager) => {
        const { number, numberScope } = await this.numberSequences.nextDocumentNumber(
          ARTICLE_ORDER_NUMBER_PREFIX,
          new Date().getFullYear(),
          manager,
        );

        return await this.ordersRepository.insert(
          manager,
          {
            orderNumber: number,
            numberScope,
            userId,
            status,
            deliveryAddress,
            currency,
            totalNet: totalNet.toFixed(4),
            shippingNet: shippingNet > 0 ? shippingNet.toFixed(4) : null,
            customerNote: dto.customerNote ?? null,
            ...customerReferencesFromPayload(dto.customerReferences),
            backorderReason,
          },
          lines,
        );
      });
    });
    const lostPromotionCodes = await this.redeemPromotions(userId, order, promotions);

    await this.auditLog.log({
      process: 'article_order.created',
      level: 'info',
      message: `Article order ${order.orderNumber} placed (${order.status})`,
      userId,
      context: { orderId: order.id, status: order.status, lines: lines.length },
    });
    await this.publish('article_order.created', order.id);

    if (order.status === ArticleOrderStatus.BACKORDERED) {
      await this.publish('article_order.backordered', order.id);
    } else if (!needsConfirmation) {
      try {
        await this.confirm(order.id);
      } catch (error) {
        // The order stays pending confirmation (still reserving); an administrator can confirm it later.
        this.logger.error(`Instant confirmation of ${order.orderNumber} failed: ${(error as Error).message}`);
      }
    }

    return { order: await this.get(order.id, userId), lostPromotionCodes };
  }

  /** Redeems the checkout codes for a new order; returns the codes that could not be redeemed. */
  private async redeemPromotions(
    userId: string,
    order: Pick<ArticleOrderEntity, 'id' | 'orderNumber' | 'currency'>,
    promotions: Array<{ code: string; articleIds: string[] }>,
  ): Promise<string[]> {
    const lost: string[] = [];

    for (const promotion of promotions) {
      if (!this.promotionRedemptions) {
        lost.push(promotion.code);
        continue;
      }

      try {
        await this.promotionRedemptions.redeemForArticleOrder(
          userId,
          promotion.code,
          order.id,
          promotion.articleIds,
          order.currency,
        );
      } catch (error) {
        lost.push(promotion.code);
        this.logger.warn(
          `Promotion code could not be redeemed for article order ${order.orderNumber}: ${(error as Error).message}`,
        );
        await this.auditLog.log({
          process: 'article_order.promotion_lost',
          level: 'warn',
          message: `Article order ${order.orderNumber} placed without a promotion code that could no longer be redeemed`,
          userId,
          context: { orderId: order.id, error: (error as Error).message },
        });
      }
    }

    return lost;
  }

  /**
   * Price breakdown of a cart before ordering: lines in the customer's billing currency and the taxes the invoice
   * will carry (same tax treatment as invoice issuance). Validates the lines like placing the order would.
   */
  async preview(userId: string, dto: PreviewArticleOrderDto): Promise<ArticleOrderPreviewDto> {
    const { currency, lines } = await this.priceLines(userId, dto.lines);
    // Stock status for the requested quantity (the catalog shows it for one unit): tells the cart whether the
    // order needs the backorder option. Coarse status only, never quantities.
    const positions = await this.reservations.positions(lines.map((line) => line.articleId));
    const taxContext = await this.taxContext.resolveForUser(userId);
    const totals = this.taxCalculation.computeLines(
      lines.map((line) => ({
        description: line.name,
        quantity: Number(line.quantity),
        unitPriceNet: Number(line.unitPriceNet),
        taxCategory: line.taxCategory,
      })),
      { taxTreatment: taxContext.treatment, forceChargeNonEuIssuerEuB2b: taxContext.forceChargeNonEuIssuerEuB2b },
    );

    return {
      currency,
      lines: lines.map((line, index) => ({
        articleId: line.articleId,
        name: line.name,
        quantity: Number(line.quantity),
        unitPriceNet: Number(line.unitPriceNet),
        lineNet: totals.lines[index]?.lineNet ?? 0,
        taxRate: totals.lines[index]?.taxRate ?? 0,
        stockStatus: this.reservations.stockStatus(positions.get(line.articleId), Number(line.quantity)),
      })),
      subtotalNet: totals.subtotalNet,
      taxTotal: totals.taxTotal,
      totalGross: totals.totalGross,
      taxBreakdown: totals.taxBreakdown.map((row) => ({ taxRate: row.taxRate, taxAmount: row.taxAmount })),
      taxNote: taxContext.treatment.invoiceNote || null,
    };
  }

  /**
   * Validated order lines priced in the customer's billing currency (explicit price, else converted at the ECB rate):
   * sellable shop articles only, each once, within the quantity rules.
   */
  private async priceLines(userId: string, input: Array<{ articleId: string; quantity: number }>) {
    const articleIds = input.map((line) => line.articleId);

    if (new Set(articleIds).size !== articleIds.length) {
      throw new BadRequestException('Each article may only be listed once');
    }

    const { currency, articles } = await this.catalog.sellableArticles(userId, articleIds);

    for (const line of input) {
      const entry = articles.get(line.articleId);

      if (!entry) {
        throw new BadRequestException('An article of the order is not available in the shop');
      }

      assertQuantity(entry.article, line.quantity);
    }

    const lines = input.map((line, position) => {
      const { article, unitPriceNet } = articles.get(line.articleId)!;

      return {
        position,
        articleId: article.id,
        articleNumber: article.articleNumber,
        name: (article.shopTitle?.trim() || article.name).slice(0, 255),
        unit: article.unit,
        quantity: String(line.quantity),
        unitPriceNet: String(unitPriceNet),
        taxCategory: article.taxCategory,
      };
    });

    return { currency, articles, lines };
  }

  /**
   * `userId` set: the customer's own orders (customer view). Unset: the tenant's orders (administration view),
   * optionally narrowed to one customer by the query's `userId`.
   */
  async list(
    userId: string | undefined,
    query: ListArticleOrdersQueryDto | ListAdminArticleOrdersQueryDto,
  ): Promise<ArticleOrdersPageDto> {
    const filters: ArticleOrderFilters = {
      userId: userId ?? ('userId' in query ? query.userId : undefined),
      status: query.status,
      search: query.search,
    };
    const { items, total } = await this.ordersRepository.findAll(
      Math.min(Math.max(query.limit ?? 25, 1), 100),
      Math.max(query.offset ?? 0, 0),
      filters,
    );

    return { items: await this.toResponses(items, userId === undefined), total };
  }

  async get(id: string, userId?: string): Promise<ArticleOrderResponseDto> {
    const [response] = await this.toResponses(
      [await this.ordersRepository.findByIdOrThrow(id, userId)],
      userId === undefined,
    );

    return response!;
  }

  /** Goods orders waiting for dispatch: the caller's own (`userId`) or the tenant's. */
  async countAwaitingDispatch(userId?: string): Promise<number> {
    const counts = await this.ordersRepository.countByStatus(userId);

    return ARTICLE_ORDER_AWAITING_DISPATCH_STATUSES.reduce((sum, status) => sum + (counts.get(status) ?? 0), 0);
  }

  async summary(userId?: string): Promise<ArticleOrdersSummaryDto> {
    const counts = await this.ordersRepository.countByStatus(userId);
    const sum = (statuses: readonly ArticleOrderStatus[]) =>
      statuses.reduce((total, status) => total + (counts.get(status) ?? 0), 0);

    return {
      total: [...counts.values()].reduce((total, count) => total + count, 0),
      open: sum(OPEN_STATUSES),
      pendingConfirmation: counts.get(ArticleOrderStatus.PENDING_CONFIRMATION) ?? 0,
      backordered: counts.get(ArticleOrderStatus.BACKORDERED) ?? 0,
    };
  }

  /** Customer cancellation: only while nothing was invoiced (pending confirmation / backordered). */
  async cancel(id: string, userId: string): Promise<ArticleOrderResponseDto> {
    const order = await this.ordersRepository.findByIdOrThrow(id, userId);

    // A confirmation that failed after invoicing leaves the order pending with an issued invoice: only an
    // administrator can resolve it (confirm again, or decline, which voids the invoice).
    if (order.invoiceId) {
      throw new ConflictException('This order was invoiced already and can no longer be cancelled');
    }

    const moved = await this.ordersRepository.transition(
      order.id,
      [...ARTICLE_ORDER_CANCELLABLE_STATUSES],
      { status: ArticleOrderStatus.CANCELLED, closedAt: new Date() },
      undefined,
      { uninvoiced: true },
    );

    if (!moved) {
      throw new ConflictException(
        'Only orders that wait for confirmation or stock and are not invoiced can be cancelled',
      );
    }

    // Requests a failed confirmation may have raised already (nothing ships for a cancelled order).
    await this.withdrawalRequests.cancelPendingFor({ articleOrderId: id }, 'Order cancelled');
    await this.cancelPromotions(id);

    await this.auditLog.log({
      process: 'article_order.cancelled',
      level: 'info',
      message: `Article order ${order.orderNumber} cancelled by the customer`,
      userId,
      context: { orderId: id },
    });
    await this.publish('article_order.cancelled', id);

    return await this.get(id, userId);
  }

  // ---- Administration ----

  /**
   * Confirms an order that waits for confirmation (also used for instant orders and fulfilled backorders): issues
   * the invoice and raises one withdrawal request per line. Runs under the reservation lock; on failure the order is
   * back in `pending_confirmation` (still reserving).
   */
  async confirm(id: string, adminUserId?: string, note?: string | null): Promise<ArticleOrderResponseDto> {
    const order = await this.ordersRepository.findByIdOrThrow(id);

    if (order.status !== ArticleOrderStatus.PENDING_CONFIRMATION) {
      throw new ConflictException('Only orders that wait for confirmation can be confirmed');
    }

    await this.reservations.withReservationLock(async () => {
      // Claim: a second confirmation finds the order confirmed already.
      const claimed = await this.ordersRepository.transition(id, [ArticleOrderStatus.PENDING_CONFIRMATION], {
        status: ArticleOrderStatus.CONFIRMED,
        confirmedAt: new Date(),
        decidedByUserId: adminUserId ?? null,
        decisionNote: note ?? null,
      });

      if (!claimed) {
        throw new ConflictException('The order was already decided');
      }

      // Read again after the claim: a confirmation that failed in the meantime may have issued the invoice already.
      const current = await this.ordersRepository.findByIdOrThrow(id);

      try {
        // A retry after a failed confirmation continues with the order's invoice (never invoice twice).
        const invoiceId = await this.ensureIssuedInvoice(current);
        const requestIds = await this.withdrawalRequests.raiseForArticleOrder(
          { ...current, invoiceId },
          current.lines ?? [],
        );

        for (const [lineId, requestId] of requestIds) {
          await this.ordersRepository.setLineRequest(lineId, requestId);
        }
      } catch (error) {
        await this.ordersRepository.transition(id, [ArticleOrderStatus.CONFIRMED], {
          status: ArticleOrderStatus.PENDING_CONFIRMATION,
          confirmedAt: null,
          decidedByUserId: null,
          decisionNote: null,
        });

        throw error;
      }
    });

    await this.auditLog.log({
      process: 'article_order.confirmed',
      level: 'info',
      message: `Article order ${order.orderNumber} confirmed`,
      userId: order.userId,
      context: { orderId: id, adminUserId: adminUserId ?? null },
    });
    await this.publish('article_order.confirmed', id);

    return await this.get(id);
  }

  async decline(id: string, adminUserId: string | undefined, note?: string | null): Promise<ArticleOrderResponseDto> {
    const order = await this.ordersRepository.findByIdOrThrow(id);
    const moved = await this.ordersRepository.transition(
      id,
      [ArticleOrderStatus.PENDING_CONFIRMATION, ArticleOrderStatus.BACKORDERED],
      {
        status: ArticleOrderStatus.DECLINED,
        decidedByUserId: adminUserId ?? null,
        decisionNote: note ?? null,
        closedAt: new Date(),
      },
    );

    if (!moved) {
      throw new ConflictException('Only orders that wait for confirmation or stock can be declined');
    }

    // Requests a failed confirmation may have raised already: nothing ships for a declined order.
    await this.withdrawalRequests.cancelPendingFor({ articleOrderId: id }, 'Order declined');

    // A confirmation that failed after invoicing left an issued invoice: declining voids it (nothing ships). Read
    // after the transition, so an invoice issued just before is not missed.
    const declined = await this.ordersRepository.findByIdOrThrow(id);

    if (declined.invoiceId && (await this.invoiceService.statusOf(declined.invoiceId)) === InvoiceStatus.DRAFT) {
      // Never issued (a confirmation stopped before issuing): nothing to void.
      await this.discardOrderDraft(declined, declined.invoiceId);
    } else if (declined.invoiceId) {
      try {
        await this.invoiceService.voidInvoice(
          declined.invoiceId,
          null,
          adminUserId,
          { articleOrderId: id },
          {
            // Printed on the void document: in the invoice's language.
            note: (language) => lineText(language, 'orderDeclinedNote', { number: order.orderNumber }),
          },
        );
      } catch (error) {
        this.logger.error(
          `Voiding the invoice of declined order ${order.orderNumber} failed: ${(error as Error).message}`,
        );
        await this.auditLog.log({
          process: 'article_order.invoice_void_failed',
          level: 'warn',
          message: `Order ${order.orderNumber} was declined, but its invoice could not be voided: void it manually`,
          userId: order.userId,
          invoiceId: declined.invoiceId,
          context: { orderId: id, error: (error as Error).message },
        });
      }
    }

    // After voiding (which gives the discount back): the order's codes are used up for good.
    await this.cancelPromotions(id);

    await this.auditLog.log({
      process: 'article_order.declined',
      level: 'info',
      message: `Article order ${order.orderNumber} declined`,
      userId: order.userId,
      context: { orderId: id, adminUserId: adminUserId ?? null },
    });
    await this.publish('article_order.declined', id);

    return await this.get(id);
  }

  /**
   * Completes a confirmed order whose goods left without a shipment (picked up, handed over): every line withdrawn,
   * nothing pending, nothing waiting in an open shipment (remove it there first). The order becomes `shipped`.
   */
  async closeWithoutShipment(
    id: string,
    adminUserId: string | undefined,
    note?: string | null,
  ): Promise<ArticleOrderResponseDto> {
    const order = await this.ordersRepository.findByIdOrThrow(id);

    if (order.status !== ArticleOrderStatus.CONFIRMED) {
      throw new ConflictException('Only confirmed orders can be closed without a shipment');
    }

    const requests = await this.withdrawalRequests.findForArticleOrders([id]);

    if (
      requests.length === 0 ||
      requests.some((request) => request.status !== InventoryWithdrawalRequestStatus.ACCEPTED)
    ) {
      throw new ConflictException('Every article of the order must be withdrawn first');
    }

    const shipments = this.shipments
      ? await this.shipments.findByIds(
          requests.map((request) => request.shipmentId).filter((value): value is string => !!value),
        )
      : [];

    if (shipments.some((shipment) => shipment.status === ShipmentStatus.OPEN)) {
      throw new ConflictException('An article of the order is in an open shipment: ship it or remove it there first');
    }

    const moved = await this.ordersRepository.transition(id, [ArticleOrderStatus.CONFIRMED], {
      status: ArticleOrderStatus.SHIPPED,
      closedAt: new Date(),
      decidedByUserId: adminUserId ?? null,
      decisionNote: note ?? null,
    });

    if (!moved) {
      throw new ConflictException('The order changed in the meantime');
    }

    await this.auditLog.log({
      process: 'article_order.closed_without_shipment',
      level: 'info',
      message: `Article order ${order.orderNumber} closed without a shipment`,
      userId: order.userId,
      context: { orderId: id, adminUserId: adminUserId ?? null, note: note ?? null },
    });
    await this.publish('article_order.shipped', id);

    return await this.get(id);
  }

  // ---- Backorders (job) ----

  async findBackorderedIds(): Promise<string[]> {
    return await this.ordersRepository.findBackorderedIds();
  }

  /** Confirmed orders whose status sync was missed (repaired by the article order job). */
  async findUnsyncedConfirmedIds(): Promise<string[]> {
    return await this.ordersRepository.findUnsyncedConfirmedIds();
  }

  /** Administrator retry: only backordered orders (409 otherwise); a still short order stays backordered. */
  async retryBackorderNow(id: string): Promise<void> {
    const order = await this.ordersRepository.findByIdOrThrow(id);

    if (order.status !== ArticleOrderStatus.BACKORDERED) {
      throw new ConflictException('Only backordered orders can be retried');
    }

    await this.retryBackorder(id);
  }

  /**
   * Places a backordered order again once every line is available: it becomes `pending_confirmation` and is
   * confirmed right away unless an article needs confirmation. Still short: stays backordered (reason refreshed).
   */
  async retryBackorder(id: string): Promise<void> {
    const order = await this.ordersRepository.findByIdOrThrow(id);

    if (order.status !== ArticleOrderStatus.BACKORDERED) {
      return;
    }

    const lines = order.lines ?? [];
    const placed = await this.reservations.withReservationLock(async () => {
      const shortages = await this.reservations.shortages(
        lines.map((line) => ({ articleId: line.articleId, quantity: Number(line.quantity) })),
      );

      if (shortages.length > 0) {
        await this.ordersRepository.update(id, { backorderReason: describeShortages(shortages) });

        return false;
      }

      // Promoting reserves stock: a customer at the cap keeps the order backordered until another order is decided.
      if ((await this.ordersRepository.countUnconfirmedOrders(order.userId)) >= UNCONFIRMED_ORDERS_MAX_PER_USER) {
        return false;
      }

      return await this.ordersRepository.transition(id, [ArticleOrderStatus.BACKORDERED], {
        status: ArticleOrderStatus.PENDING_CONFIRMATION,
        backorderReason: null,
      });
    });

    if (!placed) {
      return;
    }

    await this.auditLog.log({
      process: 'article_order.backorder_fulfilled',
      level: 'info',
      message: `Backordered article order ${order.orderNumber} is in stock again`,
      userId: order.userId,
      context: { orderId: id },
    });

    const handlings = await this.dataSource.query(
      `SELECT DISTINCT order_handling FROM billing_inventory_articles WHERE id = ANY($1::uuid[])`,
      [lines.map((line) => line.articleId)],
    );
    const needsConfirmation = (handlings as Array<{ order_handling: string }>).some(
      (row) => row.order_handling === OrderHandling.CONFIRMATION,
    );

    if (!needsConfirmation) {
      await this.confirm(id);
    }
  }

  // ---- Fulfilment tracking ----

  /**
   * Re-evaluates a confirmed order after one of its withdrawal requests was decided: every request accepted →
   * `shipped`; any rejected → `partially_rejected` (once nothing is pending any more).
   */
  async syncFulfilment(orderId: string): Promise<void> {
    const order = await this.ordersRepository.findByIdOrThrow(orderId).catch(() => null);

    if (!order || order.status !== ArticleOrderStatus.CONFIRMED) {
      return;
    }

    const requests = await this.withdrawalRequests.findForArticleOrders([orderId]);
    const statuses = requests.map((request) => request.status);

    if (statuses.length === 0 || statuses.includes(InventoryWithdrawalRequestStatus.PENDING)) {
      return;
    }

    const allAccepted = statuses.every((status) => status === InventoryWithdrawalRequestStatus.ACCEPTED);

    // Accepted lines are withdrawn; the order is shipped once every line is in a dispatched shipment.
    if (allAccepted && !(await this.allDispatched(requests))) {
      return;
    }

    const shipped = allAccepted;
    const next = shipped ? ArticleOrderStatus.SHIPPED : ArticleOrderStatus.PARTIALLY_REJECTED;

    if (
      await this.ordersRepository.transition(orderId, [ArticleOrderStatus.CONFIRMED], {
        status: next,
        closedAt: new Date(),
      })
    ) {
      await this.auditLog.log({
        process: `article_order.${next}`,
        level: 'info',
        message: `Article order ${order.orderNumber} ${next.replace('_', ' ')}`,
        userId: order.userId,
        context: { orderId },
      });

      if (shipped) {
        await this.publish('article_order.shipped', orderId);
      }
    }
  }

  // ---- Internals ----

  /** Every request is in a shipped or delivered shipment. */
  private async allDispatched(requests: Array<{ shipmentId?: string | null }>): Promise<boolean> {
    const dispatched = await this.dispatchedShipmentIds(requests);

    return requests.every((request) => !!request.shipmentId && dispatched.has(request.shipmentId));
  }

  private async dispatchedShipmentIds(requests: Array<{ shipmentId?: string | null }>): Promise<Set<string>> {
    const ids = [...new Set(requests.map((request) => request.shipmentId).filter((id): id is string => !!id))];

    if (!this.shipments || ids.length === 0) {
      return new Set();
    }

    return new Set(
      (await this.shipments.findByIds(ids))
        .filter((shipment) => DISPATCHED_SHIPMENT_STATUSES.includes(shipment.status))
        .map((shipment) => shipment.id),
    );
  }

  private async assertBelowUnconfirmedCap(userId: string): Promise<void> {
    if ((await this.ordersRepository.countUnconfirmedOrders(userId)) >= UNCONFIRMED_ORDERS_MAX_PER_USER) {
      throw new ConflictException(
        `At most ${UNCONFIRMED_ORDERS_MAX_PER_USER} orders may wait for confirmation at a time`,
      );
    }
  }

  /**
   * The order's invoice, issued: created as a draft and stored on the order BEFORE issuing, so a failure after the
   * invoice was committed (PDF, e-mail) is retried with the same invoice instead of a second one. A failure before
   * the commit discards the draft (issued by hand later it would raise withdrawal requests next to the order's own).
   */
  private async ensureIssuedInvoice(order: ArticleOrderEntity): Promise<string> {
    let invoiceId = order.invoiceId ?? null;

    if (!invoiceId) {
      const orderLines = order.lines ?? [];
      // Generated texts (shipping, promotions, note) in the language the invoice is issued in (frozen on issue).
      const language = await customerLineLanguage(this.languages, order.userId);
      // Lines reference their article (cost center of the revenue: article default), but the order lines raise the
      // withdrawal requests themselves (with the delivery address): issuing must not raise a second one per line.
      const articleLines: LineItemInput[] = orderLines.map((line) => ({
        description: `${line.name} (${line.articleNumber})`,
        quantity: Number(line.quantity),
        unitPriceNet: Number(line.unitPriceNet),
        taxCategory: line.taxCategory,
        inventoryArticleId: line.articleId,
      }));
      // Promotions of the order: discount lines per tax category; the redemptions are used up together with the
      // draft (given back when the draft fails, is discarded or the invoice is voided).
      const promotions = this.promotionApplications
        ? await this.promotionApplications.calculateArticleOrderPromotions({
            articleOrderId: order.id,
            currency: order.currency,
            language,
            lines: orderLines.map((line) => ({
              articleId: line.articleId,
              lineNet: Math.round(Number(line.quantity) * Number(line.unitPriceNet) * 100) / 100,
              taxCategory: line.taxCategory,
            })),
          })
        : { discountLines: [], applications: [], redemptionUpdates: [] };
      const rollback: RedemptionUpdateRollback[] =
        this.promotionApplications && promotions.redemptionUpdates.length > 0
          ? await this.promotionApplications.commitRedemptionUpdatesWithRollback(promotions.redemptionUpdates)
          : [];
      let draftId: string;

      try {
        const draft = await this.invoiceService.createDraft({
          userId: order.userId,
          currency: order.currency,
          lineInputs: [
            ...articleLines,
            ...promotions.discountLines,
            ...this.shippingLines(order, orderLines, language),
          ],
          promotionApplications: promotions.applications,
          note: lineText(language, 'orderNote', { number: order.orderNumber }),
          language,
          customerReferences: pickCustomerReferences(order),
        });

        draftId = draft.id;
      } catch (error) {
        if (rollback.length > 0) {
          await this.promotionApplications?.rollbackRedemptionUpdates(rollback);
        }

        throw error;
      }

      invoiceId = draftId;
      await this.ordersRepository.update(order.id, { invoiceId });
    }

    if ((await this.invoiceService.statusOf(invoiceId)) !== InvoiceStatus.DRAFT) {
      return invoiceId;
    }

    try {
      await this.invoiceIssuance.issueDraft(invoiceId, { inventoryRequestsBySource: true });
    } catch (error) {
      if ((await this.invoiceService.statusOf(invoiceId).catch(() => null)) === InvoiceStatus.DRAFT) {
        await this.discardOrderDraft(order, invoiceId);
      }

      throw error;
    }

    return invoiceId;
  }

  /** Net shipping charge of an order (0 when free or not configured); throws when the goods cannot be shipped. */
  private async quoteShipping(
    currency: string,
    country: string | null | undefined,
    lines: Array<{ articleId: string; quantity: string; unitPriceNet: string }>,
    articles: Map<string, { article: { weightKg?: string | number | null } }>,
    goodsNet: number,
  ): Promise<number> {
    if (!this.shippingQuotes) {
      return 0;
    }

    const quote = await this.shippingQuotes.quote({
      currency,
      country,
      weightKg: goodsWeightKg(
        lines.map((line) => ({
          weightKg: articles.get(line.articleId)?.article.weightKg,
          quantity: Number(line.quantity),
        })),
      ),
      goodsNet,
    });

    this.shippingQuotes.assertShippable(quote);

    return quote.net;
  }

  /** The order's shipping charge as invoice lines: shared over the goods' tax categories (VAT follows the goods). */
  private shippingLines(
    order: Pick<ArticleOrderEntity, 'shippingNet'>,
    orderLines: Array<{ quantity: string; unitPriceNet: string; taxCategory: TaxCategory }>,
    language: OutputLanguage,
  ): LineItemInput[] {
    const net = Number(order.shippingNet ?? 0);

    return splitShippingByTaxCategory(
      net,
      orderLines.map((line) => ({
        taxCategory: line.taxCategory,
        net: Number(line.quantity) * Number(line.unitPriceNet),
      })),
      TaxCategory.STANDARD,
    ).map((share) => ({
      description: lineText(language, 'shipping'),
      quantity: 1,
      unitPriceNet: share.net,
      taxCategory: share.taxCategory,
      lineKind: SHIPPING_LINE_KIND,
    }));
  }

  private async discardOrderDraft(order: Pick<ArticleOrderEntity, 'id' | 'orderNumber'>, invoiceId: string) {
    try {
      // The draft's promotion discounts are given back before the draft (and its applications) are deleted.
      await this.promotionApplications?.revertPromotionApplicationsForInvoice(invoiceId);
      await this.invoiceService.discardDraft(invoiceId);
      await this.ordersRepository.update(order.id, { invoiceId: null });
    } catch (error) {
      this.logger.error(`Discarding the invoice draft of ${order.orderNumber} failed: ${(error as Error).message}`);
    }
  }

  /** Cancels the promotion redemptions of a cancelled or declined order (failures are logged, never thrown). */
  private async cancelPromotions(orderId: string): Promise<void> {
    try {
      await this.promotionRedemptions?.cancelForArticleOrder(orderId);
    } catch (error) {
      this.logger.error(`Cancelling the promotions of article order ${orderId} failed: ${(error as Error).message}`);
    }
  }

  private async publish(event: BillingNotificationEventType, orderId: string): Promise<void> {
    try {
      const response = await this.get(orderId);

      this.notifications.publish(event, toArticleOrderWebhookPayload(response), response.userId);
    } catch (error) {
      this.logger.error(`Publishing ${event} for ${orderId} failed: ${(error as Error).message}`);
    }
  }

  private async toResponses(orders: ArticleOrderEntity[], includeEmail: boolean): Promise<ArticleOrderResponseDto[]> {
    const requests = await this.withdrawalRequests.findForArticleOrders(orders.map((order) => order.id));
    const dispatched = await this.dispatchedShipmentIds(requests);
    // Line fulfilment: the request status, `shipped` once its shipment left (accepted = withdrawn, not shipped yet).
    const requestStatus = new Map<string, string>(
      requests.map((request) => [
        request.id,
        request.status === InventoryWithdrawalRequestStatus.ACCEPTED &&
        request.shipmentId &&
        dispatched.has(request.shipmentId)
          ? 'shipped'
          : request.status,
      ]),
    );
    const emails = new Map<string, string | null>();

    if (includeEmail) {
      for (const userId of new Set(orders.map((order) => order.userId))) {
        emails.set(userId, (await this.usersRepository.findByIdForTenant(userId))?.email ?? null);
      }
    }

    return orders.map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      userId: order.userId,
      ...(includeEmail ? { customerEmail: emails.get(order.userId) ?? null } : {}),
      status: order.status,
      deliveryAddress: order.deliveryAddress,
      currency: order.currency,
      totalNet: Number(order.totalNet),
      shippingNet: order.shippingNet === null || order.shippingNet === undefined ? null : Number(order.shippingNet),
      customerNote: order.customerNote ?? null,
      customerReferences: toCustomerReferencesPayload(order),
      invoiceId: order.invoiceId ?? null,
      confirmedAt: order.confirmedAt?.toISOString() ?? null,
      decisionNote: order.decisionNote ?? null,
      backorderReason: order.backorderReason ?? null,
      closedAt: order.closedAt?.toISOString() ?? null,
      withdrawnAt: order.withdrawnAt?.toISOString() ?? null,
      withdrawalEligibility: evaluateArticleOrderWithdrawal(
        order.status,
        requests.filter((request) => request.articleOrderId === order.id),
      ),
      lines: (order.lines ?? []).map((line: ArticleOrderLineEntity) => ({
        id: line.id,
        position: line.position,
        articleId: line.articleId,
        articleNumber: line.articleNumber,
        name: line.name,
        unit: line.unit,
        quantity: Number(line.quantity),
        unitPriceNet: Number(line.unitPriceNet),
        lineNet: Math.round(Number(line.quantity) * Number(line.unitPriceNet) * 10_000) / 10_000,
        taxCategory: line.taxCategory,
        withdrawalRequestId: line.withdrawalRequestId ?? null,
        fulfillmentStatus: line.withdrawalRequestId ? (requestStatus.get(line.withdrawalRequestId) ?? null) : null,
      })),
      createdAt: order.createdAt.toISOString(),
      updatedAt: order.updatedAt.toISOString(),
    }));
  }
}

function assertQuantity(article: InventoryArticleEntity, quantity: number): void {
  const max = article.shopMaxQuantityPerOrder;

  if (max !== null && max !== undefined && toMilli(quantity) > toMilli(max)) {
    throw new BadRequestException(`At most ${Number(max)} of ${article.shopTitle || article.name} per order`);
  }

  // Countable units (pieces, packs, ...) are ordered in whole numbers.
  if (!['kg', 'g', 'l', 'ml', 'm', 'm2', 'm3'].includes(article.unit) && toMilli(quantity) % 1000 !== 0) {
    throw new BadRequestException(`${article.shopTitle || article.name} can only be ordered in whole units`);
  }
}
