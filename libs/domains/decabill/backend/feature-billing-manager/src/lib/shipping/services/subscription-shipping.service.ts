import { AUDIT_LOGS, type AuditLogsApi, OUTPUT_LANGUAGE, type OutputLanguageApi } from '@decabill/platform-api';
import { CUSTOMER_CURRENCIES, type CustomerCurrenciesApi } from '@decabill/profiles-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { openPositionCurrency } from '@forepath/shared/shared/util-currency';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { DataSource, In } from 'typeorm';

import { InvoiceStatus } from '../../constants/invoice-status.constants';
import type { ServicePlanEntity } from '../../entities/service-plan.entity';
import type { SubscriptionEntity } from '../../entities/subscription.entity';
import { InventoryArticleEntity } from '../../inventory/entities/inventory-article.entity';
import { InvoicesRepository } from '../../repositories/invoices.repository';
import { OpenPositionsRepository } from '../../repositories/open-positions.repository';
import { WithdrawalRefundService } from '../../services/withdrawal-refund.service';
import { ShopCatalogService, planShipsGoods } from '../../shop/services/shop-catalog.service';
import { customerLineLanguage, lineText } from '../../utils/line-text.util';
import { resolvePlanTaxCategory } from '../../utils/plan-tax.utils';
import {
  SHIPPING_ADJUSTMENT_KIND,
  SHIPPING_LINE_KIND,
  subscriptionShippingSourceRef,
} from '../constants/shipping.constants';
import { goodsWeightKg } from '../utils/shipping-split.util';

import { type ShippingQuote, ShippingQuoteService } from './shipping-quote.service';

type PlanGoods = Pick<ServicePlanEntity, 'inventoryArticles'>;

/**
 * Shipping of plans that ship goods: quoted from the plan's articles (weight; goods value at their shop prices for
 * the free-shipping threshold) and charged once per subscription, on its next invoice (open position adjustment
 * `shipping`, idempotent by subscription).
 */
@Injectable()
export class SubscriptionShippingService {
  private readonly logger = new Logger(SubscriptionShippingService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly quotes: ShippingQuoteService,
    private readonly catalog: ShopCatalogService,
    private readonly openPositions: OpenPositionsRepository,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
    @Inject(CUSTOMER_CURRENCIES) private readonly customerCurrency: CustomerCurrenciesApi,
    private readonly invoices: InvoicesRepository,
    @Optional() private readonly withdrawalRefund?: WithdrawalRefundService,
    @Optional() @Inject(OUTPUT_LANGUAGE) private readonly languages?: OutputLanguageApi,
  ) {}

  /** Quote for one subscription of `plan` (not_configured for plans without goods). */
  async quoteForPlan(plan: PlanGoods, currency: string, country: string | null | undefined): Promise<ShippingQuote> {
    if (!planShipsGoods(plan)) {
      return { status: 'not_configured', net: 0, zoneName: null, zoneId: null, rateId: null };
    }

    const entries = (plan.inventoryArticles ?? []).filter((entry) => entry.articleId && Number(entry.quantity) > 0);
    const rows = await this.dataSource.getRepository(InventoryArticleEntity).find({
      where: { id: In(entries.map((entry) => entry.articleId)), tenantId: getRequiredTenantId() },
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    const prices = await this.catalog.pricesIn(rows, currency);
    const goodsNet = entries.reduce(
      (sum, entry) => sum + (prices.get(entry.articleId) ?? 0) * Number(entry.quantity),
      0,
    );

    return await this.quotes.quote({
      currency,
      country,
      weightKg: goodsWeightKg(
        entries.map((entry) => ({ weightKg: byId.get(entry.articleId)?.weightKg, quantity: Number(entry.quantity) })),
      ),
      goodsNet,
    });
  }

  /** Throws the customer-safe reason when the plan's goods cannot be shipped to `country` (customer's currency). */
  async assertShippable(userId: string, plan: PlanGoods, country: string | null | undefined): Promise<void> {
    this.quotes.assertShippable(await this.quoteForPlan(plan, await this.customerCurrency.resolve(userId), country));
  }

  /**
   * Statutory withdrawal: the shipping charge is refunded (EU rule for standard delivery). Not billed yet: the charge is
   * dropped; billed: its shipping lines are credited (credit note per rate, payment refund like article orders).
   * Never throws (logged and audited for the administrators).
   */
  async refundOnWithdrawal(
    subscription: Pick<SubscriptionEntity, 'id' | 'number' | 'userId'>,
    plan: Pick<ServicePlanEntity, 'id' | 'taxCategory'>,
    withdrawnAt: Date,
  ): Promise<void> {
    try {
      const position = await this.openPositions.findBySourceRef(subscriptionShippingSourceRef(subscription.id));

      if (!position) {
        return;
      }

      if (!position.invoiceRefId) {
        await this.openPositions.deleteUnbilled(position.id);

        return;
      }

      const invoice = await this.invoices.findById(position.invoiceRefId);

      if (
        !invoice ||
        ![InvoiceStatus.ISSUED, InvoiceStatus.PARTIALLY_PAID, InvoiceStatus.PAID, InvoiceStatus.OVERDUE].includes(
          invoice.status,
        )
      ) {
        return;
      }

      await this.withdrawalRefund?.applyArticleOrderWithdrawalCredit({
        invoice,
        orderId: subscription.id,
        orderNumber: subscription.number,
        taxCategoryByArticle: new Map(),
        withdrawnAt,
        subject: 'subscription_shipping',
        fallbackTaxCategory: resolvePlanTaxCategory(plan),
        lineFilter: (line) =>
          line.lineKind === SHIPPING_LINE_KIND &&
          line.servicePlanId === plan.id &&
          line.description === position.description,
      });
    } catch (error) {
      this.logger.error(`Shipping refund for ${subscription.number} failed: ${(error as Error).message}`);
      await this.auditLog.log({
        process: 'subscription.withdraw.shipping_refund_failed',
        level: 'error',
        message: `Shipping of ${subscription.number} could not be refunded: ${(error as Error).message}`,
        userId: subscription.userId,
        context: { subscriptionId: subscription.id },
      });
    }
  }

  /**
   * The subscription became active: charge shipping once (next invoice). Never throws: activation must not fail on
   * shipping; an undeliverable quote at this point (rates changed after ordering) is logged for the administrators.
   */
  async chargeOnce(
    subscription: Pick<SubscriptionEntity, 'id' | 'number' | 'userId' | 'currency' | 'deliveryAddress'>,
    plan: PlanGoods & Pick<ServicePlanEntity, 'name'>,
  ): Promise<void> {
    if (!planShipsGoods(plan)) {
      return;
    }

    try {
      const quote = await this.quoteForPlan(plan, subscription.currency, subscription.deliveryAddress?.country);

      if (quote.status === 'unavailable') {
        await this.auditLog.log({
          process: 'shipping.subscription_unquoted',
          level: 'warn',
          message: `No shipping charged for ${subscription.number}: ${quote.message}`,
          userId: subscription.userId,
          context: { subscriptionId: subscription.id, reason: quote.reason },
        });

        return;
      }

      if (quote.net <= 0) {
        return;
      }

      // Printed on the customer's next invoice: in the customer's language.
      const language = await customerLineLanguage(this.languages, subscription.userId);
      const { created } = await this.openPositions.createUniqueBySourceRef({
        subscriptionId: subscription.id,
        userId: subscription.userId,
        description: lineText(language, 'shippingFor', { name: plan.name }).slice(0, 500),
        billUntil: new Date(),
        skipIfNoBillableAmount: false,
        adjustmentNet: quote.net.toFixed(4),
        adjustmentKind: SHIPPING_ADJUSTMENT_KIND,
        sourceRef: subscriptionShippingSourceRef(subscription.id),
        ...openPositionCurrency(subscription.currency),
      });

      if (created) {
        await this.auditLog.log({
          process: 'shipping.subscription_charged',
          level: 'info',
          message: `Shipping ${quote.net.toFixed(2)} ${subscription.currency} charged for ${subscription.number}`,
          userId: subscription.userId,
          context: { subscriptionId: subscription.id, zone: quote.zoneName },
        });
      }
    } catch (error) {
      this.logger.error(`Shipping charge for ${subscription.number} failed: ${(error as Error).message}`);
    }
  }
}
