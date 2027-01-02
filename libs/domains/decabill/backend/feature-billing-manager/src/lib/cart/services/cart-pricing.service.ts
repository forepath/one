import { serviceKindOf } from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { roundCurrencyAmount } from '@forepath/shared/shared/util-currency';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { DataSource, In } from 'typeorm';

import { PromotionAdvantageType } from '../../constants/promotion.constants';
import { TaxCategory } from '../../constants/tax-category.constants';
import type { PromotionEntity } from '../../entities/promotion.entity';
import { BillingIntervalType, type ServicePlanEntity } from '../../entities/service-plan.entity';
import { InventoryArticleEntity } from '../../inventory/entities/inventory-article.entity';
import { InventoryArticleImagesService } from '../../inventory/services/inventory-article-images.service';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';
import { InvoiceTaxContextService } from '../../services/invoice-tax-context.service';
import {
  type FirstPeriodPrice,
  type OrderStartPrices,
  PlanPricingPreviewService,
} from '../../services/plan-pricing-preview.service';
import { PromotionRedemptionService } from '../../services/promotion-redemption.service';
import { PromotionValidationService } from '../../services/promotion-validation.service';
import { TaxCalculationService } from '../../services/tax-calculation.service';
import { ShippingQuoteService, type ShippingQuote } from '../../shipping/services/shipping-quote.service';
import { SubscriptionShippingService } from '../../shipping/services/subscription-shipping.service';
import {
  goodsWeightKg,
  splitShippingByTaxCategory,
  type ShippingShare,
} from '../../shipping/utils/shipping-split.util';
import { OrderHandling, ShopStockStatus } from '../../shop/constants/shop.constants';
import { CustomerDeliveryAddressesRepository } from '../../shop/repositories/customer-delivery-addresses.repository';
import { InventoryReservationService } from '../../shop/services/inventory-reservation.service';
import { ServicePlanImagesService } from '../../shop/services/service-plan-images.service';
import { planGoodsBackorderable, planShipsGoods, ShopCatalogService } from '../../shop/services/shop-catalog.service';
import { assertShopQuantity } from '../../shop/utils/shop-quantity.util';
import { toCustomerReferencesPayload } from '../../utils/customer-reference.utils';
import {
  buildAdvantageAmounts,
  buildAdvantageSummary,
  estimateArticleDiscounts,
  estimatePlanFirstPeriodDiscount,
} from '../../utils/promotion-advantage.util';
import { CartItemKind } from '../constants/cart.constants';
import type { CartItemResponseDto, CartItemState, CartResponseDto, CartTotalsDto } from '../dto/cart.dto';
import type { CartItemEntity } from '../entities/cart-item.entity';
import type { CartEntity } from '../entities/cart.entity';
import { maskCartAddonConfigs, maskCartRequestedConfig } from '../utils/cart-config-secrets.util';
import { customerMessage } from '../utils/customer-message.util';

const roundMoney = (value: number) => Math.round(value * 100) / 100;

/** Approximate days of one billing period (free-days estimate of the first period only). */
function periodDays(plan: Pick<ServicePlanEntity, 'billingIntervalType' | 'billingIntervalValue'>): number {
  const value = Math.max(1, Number(plan.billingIntervalValue) || 1);

  switch (plan.billingIntervalType) {
    case BillingIntervalType.HOUR:
      return value / 24;
    case BillingIntervalType.DAY:
      return value;
    case BillingIntervalType.MONTH:
      return value * 30;
    case BillingIntervalType.YEAR:
      return value * 365;
    default:
      return 30;
  }
}

/** Line data before the shared steps (promotions, taxes). */
interface DraftLine {
  item: CartItemEntity;
  response: CartItemResponseDto;
  taxCategory: TaxCategory;
  plan?: ServicePlanEntity;
  /** Article lines: weight of the line (kg). */
  weightKg?: number;
}

/** Shipping charge of the cart per currency (article order and plans that ship goods), shared over tax categories. */
interface ShippingDraft {
  currency: string;
  net: number;
  shares: ShippingShare[];
  /** A zone covers the destination and at least one component ships for free. */
  free: boolean;
}

/** The line's code still grants something: the promotion is active and redeemable today. */
function isLive(promotion: PromotionEntity, now = new Date()): boolean {
  return promotion.isActive && now >= promotion.redeemableFrom && now <= promotion.redeemableTo;
}

/**
 * Live view of a cart: every line priced in the customer's billing currency (articles: shop price; plans: the plan
 * order preview incl. server type and add-ons), stock and availability per line, the estimated discount of each
 * line's promotion code and the totals due with the order (articles, one-time plans and the first period of plans
 * billed in advance) with the taxes the invoices will carry. Nothing is stored; prices are never taken from clients.
 */
@Injectable()
export class CartPricingService {
  private readonly logger = new Logger(CartPricingService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly catalog: ShopCatalogService,
    private readonly reservations: InventoryReservationService,
    private readonly images: InventoryArticleImagesService,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly planPricingPreview: PlanPricingPreviewService,
    private readonly promotionValidation: PromotionValidationService,
    private readonly promotionRedemption: PromotionRedemptionService,
    private readonly taxCalculation: TaxCalculationService,
    private readonly taxContext: InvoiceTaxContextService,
    @Optional() private readonly shippingQuotes?: ShippingQuoteService,
    @Optional() private readonly subscriptionShipping?: SubscriptionShippingService,
    @Optional() private readonly deliveryAddresses?: CustomerDeliveryAddressesRepository,
    @Optional() private readonly planImages?: ServicePlanImagesService,
  ) {}

  async build(userId: string, cart: CartEntity | null): Promise<CartResponseDto> {
    const items = cart?.items ?? [];
    const base = {
      id: cart?.id ?? null,
      revision: cart?.revision ?? 0,
      count: items.length,
      deliveryAddressId: cart?.deliveryAddressId ?? null,
      customerNote: cart?.customerNote ?? null,
      customerReferences: toCustomerReferencesPayload(cart),
    };

    if (items.length === 0) {
      return { ...base, requiresDeliveryAddress: false, items: [], totals: [], canCheckout: false };
    }

    const lines = [
      ...(await this.articleLines(
        userId,
        items.filter((item) => item.kind === CartItemKind.ARTICLE),
      )),
      ...(await this.planLines(
        userId,
        items.filter((item) => item.kind === CartItemKind.PLAN),
      )),
    ].sort((a, b) => a.item.position - b.item.position);

    await this.applyPromotions(lines);

    const shipping = await this.shipping(userId, cart, lines);
    const totals = await this.totals(userId, lines, shipping);
    const requiresDeliveryAddress = lines.some((line) =>
      line.item.kind === CartItemKind.ARTICLE ? true : line.response.plan?.shipsGoods === true,
    );

    return {
      ...base,
      requiresDeliveryAddress,
      items: lines.map((line) => line.response),
      totals,
      canCheckout: lines.every((line) => line.response.state !== 'unavailable'),
    };
  }

  // ---- Articles ----

  private async articleLines(userId: string, items: CartItemEntity[]): Promise<DraftLine[]> {
    if (items.length === 0) {
      return [];
    }

    const ids = items.map((item) => item.articleId!);
    const [{ currency, articles }, positions, images, rows] = await Promise.all([
      this.catalog.sellableArticles(userId, ids),
      this.reservations.positions(ids),
      this.images.rowsFor(ids),
      this.dataSource
        .getRepository(InventoryArticleEntity)
        .find({ where: { id: In(ids), tenantId: getRequiredTenantId() } }),
    ]);
    const rowsById = new Map(rows.map((row) => [row.id, row]));

    return items.map((item) => {
      const quantity = Number(item.quantity);
      const sellable = articles.get(item.articleId!);
      const article = sellable?.article ?? rowsById.get(item.articleId!);
      const stockStatus = this.reservations.stockStatus(positions.get(item.articleId!), quantity);
      let state: CartItemState = 'ok';
      let issue: string | null = null;

      if (!sellable) {
        state = 'unavailable';
        issue = 'This article is no longer available in the shop';
      } else {
        try {
          assertShopQuantity(sellable.article, quantity);
        } catch (error) {
          state = 'unavailable';
          issue = (error as Error).message;
        }

        if (state === 'ok' && stockStatus === ShopStockStatus.OUT_OF_STOCK) {
          state = 'unavailable';
          issue = 'Not enough stock for this quantity';
        } else if (state === 'ok' && stockStatus === ShopStockStatus.BACKORDER) {
          state = 'backorder';
          issue = 'Not in stock: ordered as a backorder';
        }
      }

      const unitPriceNet = sellable ? Number(sellable.unitPriceNet) : null;
      const lineNet = unitPriceNet === null ? null : roundMoney(unitPriceNet * quantity);

      return {
        item,
        taxCategory: (article?.taxCategory as TaxCategory | undefined) ?? TaxCategory.STANDARD,
        weightKg: goodsWeightKg([{ weightKg: article?.weightKg, quantity }]),
        response: {
          id: item.id,
          kind: CartItemKind.ARTICLE,
          position: item.position,
          promotionCode: item.promotionCode ?? null,
          currency,
          article: {
            articleId: item.articleId!,
            articleNumber: article?.articleNumber ?? '',
            name: (article?.shopTitle?.trim() || article?.name) ?? '',
            unit: article?.unit ?? 'piece',
            quantity,
            imageId: images.find((image) => image.articleId === item.articleId)?.id ?? null,
            unitPriceNet,
            stockStatus,
            availableQuantity: this.reservations.sellableQuantity(positions.get(item.articleId!)),
            allowsBackorder: positions.get(item.articleId!)?.allowBackorders === true,
            needsConfirmation: article?.orderHandling === OrderHandling.CONFIRMATION,
          },
          dueNowNet: lineNet,
          setupNet: 0,
          recurringNet: null,
          discountNet: 0,
          promotionSummary: null,
          promotion: null,
          taxRate: 0,
          state,
          issue,
        },
      };
    });
  }

  // ---- Plans ----

  private async planLines(userId: string, items: CartItemEntity[]): Promise<DraftLine[]> {
    const lines: DraftLine[] = [];

    for (const item of items) {
      lines.push(await this.planLine(userId, item));
    }

    return lines;
  }

  private async planLine(userId: string, item: CartItemEntity): Promise<DraftLine> {
    const plan = await this.servicePlansRepository.findById(item.planId!);
    let state: CartItemState = 'ok';
    let issue: string | null = null;
    let periodNet: number | null = null;
    let firstPeriod: FirstPeriodPrice | null = null;
    let start: OrderStartPrices = {};
    let currency = '';
    let addons: Array<{ id: string; name: string; periodPrice: number | null }> = [];
    let taxCategory = TaxCategory.STANDARD;

    if (!plan || !plan.isActive) {
      state = 'unavailable';
      issue = 'This plan is no longer available for ordering';
    } else {
      try {
        const preview = await this.planPricingPreview.preview(userId, {
          planId: plan.id,
          requestedConfig: item.requestedConfig ?? undefined,
          addonIds: item.addonIds ?? [],
        });
        // The preview's add-on lines differ per currency branch (unavailable / invalid flags): one shape here.
        const addonLines = (preview.addonLines ?? []) as Array<{
          addonId: string;
          name: string;
          periodPrice: number | null;
          invalid?: boolean;
        }>;

        currency = preview.currency;
        taxCategory = (preview.taxCategory as TaxCategory) ?? TaxCategory.STANDARD;
        addons = addonLines
          .filter((line) => !line.invalid)
          .map((line) => ({ id: line.addonId, name: line.name, periodPrice: line.periodPrice }));

        if ((preview as { priceUnavailable?: boolean }).priceUnavailable) {
          state = 'unavailable';
          issue = 'This plan has no price in your billing currency';
        } else {
          periodNet = roundMoney(Number(preview.grandTotal));
          firstPeriod = preview.firstPeriod ?? null;
          start = { setup: preview.setup, firstRate: preview.firstRate };
        }

        if (addonLines.some((line) => line.invalid)) {
          state = 'unavailable';
          issue = 'An add-on is not available with this configuration';
        }
      } catch (error) {
        state = 'unavailable';
        issue = customerMessage(error);
      }
    }

    const shipsGoods = plan ? planShipsGoods(plan) : false;
    let stockStatus = ShopStockStatus.IN_STOCK;

    if (plan && shipsGoods) {
      stockStatus = await this.reservations.combinedStockStatus(
        (plan.inventoryArticles ?? [])
          .filter((entry) => entry.articleId && Number(entry.quantity) > 0)
          .map((entry) => ({ articleId: entry.articleId, quantity: Number(entry.quantity) })),
      );

      const backorderable = planGoodsBackorderable(plan);

      if (state === 'ok' && stockStatus === ShopStockStatus.OUT_OF_STOCK) {
        state = 'unavailable';
        issue = 'The articles of this plan are out of stock';
      } else if (state === 'ok' && stockStatus === ShopStockStatus.BACKORDER) {
        state = backorderable ? 'backorder' : 'unavailable';
        issue = backorderable
          ? 'The articles of this plan are not in stock: ordered as a backorder'
          : 'The articles of this plan are not in stock';
      }
    }

    const oneTime = plan?.billingIntervalType === BillingIntervalType.ONCE;
    const chargedNow = oneTime || plan?.billInAdvance === true;
    const cover = plan && this.planImages ? ((await this.planImages.refsFor([plan])).get(plan.id)?.[0] ?? null) : null;

    return {
      item,
      plan: plan ?? undefined,
      taxCategory,
      response: {
        id: item.id,
        kind: CartItemKind.PLAN,
        position: item.position,
        promotionCode: item.promotionCode ?? null,
        currency,
        plan: {
          planId: item.planId!,
          planName: plan?.name ?? '',
          billingIntervalType: plan?.billingIntervalType ?? BillingIntervalType.MONTH,
          billingIntervalValue: Number(plan?.billingIntervalValue ?? 1),
          billInAdvance: plan?.billInAdvance === true,
          addonIds: item.addonIds ?? [],
          addons,
          requestedConfig: maskCartRequestedConfig(item.requestedConfig),
          addonConfigs: maskCartAddonConfigs(item.addonConfigs),
          needsConfirmation: plan?.orderHandling === OrderHandling.CONFIRMATION,
          serviceKind: serviceKindOf(plan?.serviceType),
          shipsGoods,
          stockStatus,
          firstPeriod: firstPeriod
            ? {
                endsAt: firstPeriod.endsAt,
                days: firstPeriod.days,
                fullDays: firstPeriod.fullDays,
                totalNet: firstPeriod.totalNet,
              }
            : null,
          setupNet: start.setup?.totalNet ?? 0,
          firstRate: start.firstRate ? { totalNet: start.firstRate.totalNet, endsAt: start.firstRate.endsAt } : null,
          image: cover ? { id: cover.id, ...(cover.articleId ? { articleId: cover.articleId } : {}) } : null,
        },
        dueNowNet:
          periodNet === null
            ? null
            : chargedNow
              ? (firstPeriod?.totalNet ?? start.firstRate?.totalNet ?? periodNet)
              : 0,
        setupNet: periodNet === null ? 0 : (start.setup?.totalNet ?? 0),
        recurringNet: periodNet === null || oneTime ? null : periodNet,
        discountNet: 0,
        promotionSummary: null,
        promotion: null,
        taxRate: 0,
        state,
        issue,
      },
    };
  }

  // ---- Promotions ----

  /** Estimated discount of each line's code on what is due now (the invoices apply the real one). */
  private async applyPromotions(lines: DraftLine[]): Promise<void> {
    const codes = [...new Set(lines.map((line) => line.item.promotionCode).filter((code): code is string => !!code))];

    for (const code of codes) {
      const coded = lines.filter((line) => line.item.promotionCode === code && line.response.state !== 'unavailable');
      const promotion = await this.promotionValidation.resolvePromotion(code).catch(() => null);

      if (!promotion || !isLive(promotion) || coded.length === 0) {
        continue;
      }

      const currency = coded[0]!.response.currency;
      const amounts = await this.promotionAmounts(promotion, currency);
      const articles = coded.filter((line) => line.item.kind === CartItemKind.ARTICLE);

      if (articles.length > 0) {
        const discounts = estimateArticleDiscounts(
          promotion,
          articles.map((line) => ({ key: line.item.id, net: line.response.dueNowNet ?? 0 })),
          { ...amounts, currency },
        );

        for (const line of articles) {
          line.response.discountNet = discounts.get(line.item.id) ?? 0;
        }
      }

      for (const line of coded.filter((candidate) => candidate.item.kind === CartItemKind.PLAN)) {
        const dueNow = line.response.dueNowNet ?? 0;

        line.response.promotionSummary = buildAdvantageSummary(promotion, currency, amounts.fixedAmountNet);
        line.response.promotion = {
          advantageType: promotion.advantageType,
          ...buildAdvantageAmounts(promotion, currency, amounts.fixedAmountNet),
        };
        line.response.discountNet =
          dueNow > 0
            ? roundCurrencyAmount(
                Math.min(
                  dueNow,
                  estimatePlanFirstPeriodDiscount(promotion, {
                    periodNet: dueNow,
                    ...amounts,
                    periodDays:
                      line.response.plan?.firstPeriod?.days ?? (line.plan ? periodDays(line.plan) : undefined),
                  }),
                ),
                currency,
              )
            : 0;
      }
    }
  }

  /** Fixed amount / percentage cap of the promotion in the line currency (none when no rate is known). */
  private async promotionAmounts(
    promotion: PromotionEntity,
    currency: string,
  ): Promise<{ fixedAmountNet?: number; maxDiscountNet?: number | null }> {
    try {
      if (promotion.advantageType === PromotionAdvantageType.FIXED_AMOUNT_NET) {
        return { fixedAmountNet: await this.promotionRedemption.fixedAmountIn(promotion, currency) };
      }

      if (promotion.advantageType === PromotionAdvantageType.PERCENTAGE) {
        return { maxDiscountNet: await this.promotionRedemption.maxDiscountIn(promotion, currency) };
      }
    } catch (error) {
      this.logger.warn(`Promotion ${promotion.code} has no amount in ${currency}: ${(error as Error).message}`);

      return { fixedAmountNet: 0 };
    }

    return {};
  }

  // ---- Shipping ----

  /**
   * Shipping as the checkout will charge it: one charge for all article lines (they become one article order) and one
   * per plan that ships goods, to the chosen delivery address (else the default one). Lines whose goods cannot be
   * shipped there become unavailable with the reason. Without an address nothing is quoted (the checkout needs one).
   */
  private async shipping(userId: string, cart: CartEntity | null, lines: DraftLine[]): Promise<ShippingDraft[]> {
    if (!this.shippingQuotes || !this.deliveryAddresses) {
      return [];
    }

    const country = await this.destinationCountry(userId, cart);

    if (!country) {
      return [];
    }

    const drafts = new Map<string, ShippingDraft>();
    const add = (currency: string, quote: ShippingQuote, shares: ShippingShare[]) => {
      const draft = drafts.get(currency) ?? { currency, net: 0, shares: [], free: false };

      draft.net = roundMoney(draft.net + quote.net);
      draft.shares.push(...shares);
      draft.free = draft.free || quote.status === 'free';
      drafts.set(currency, draft);
    };
    const block = (line: DraftLine, quote: ShippingQuote) => {
      line.response.state = 'unavailable';
      line.response.issue = quote.message ?? 'The goods cannot be shipped to this address';
    };
    const articles = lines.filter(
      (line) =>
        line.item.kind === CartItemKind.ARTICLE && line.response.state !== 'unavailable' && line.response.currency,
    );

    if (articles.length > 0) {
      const currency = articles[0]!.response.currency;
      const goods = articles.map((line) => ({
        taxCategory: line.taxCategory,
        net: Math.max(0, line.response.dueNowNet ?? 0),
      }));
      const quote = await this.shippingQuotes.quote({
        currency,
        country,
        weightKg: articles.reduce((sum, line) => sum + (line.weightKg ?? 0), 0),
        goodsNet: goods.reduce((sum, line) => sum + line.net, 0),
      });

      if (quote.status === 'unavailable') {
        articles.forEach((line) => block(line, quote));
      } else {
        add(currency, quote, splitShippingByTaxCategory(quote.net, goods, TaxCategory.STANDARD));
      }
    }

    for (const line of lines) {
      if (!line.plan || line.response.plan?.shipsGoods !== true || line.response.state === 'unavailable') {
        continue;
      }

      const quote = this.subscriptionShipping
        ? await this.subscriptionShipping.quoteForPlan(line.plan, line.response.currency, country)
        : null;

      if (!quote) {
        continue;
      }

      if (quote.status === 'unavailable') {
        block(line, quote);
      } else {
        add(line.response.currency, quote, quote.net > 0 ? [{ taxCategory: line.taxCategory, net: quote.net }] : []);
      }
    }

    return [...drafts.values()];
  }

  /** Country of the cart's delivery address (else the customer's default address); null without one. */
  private async destinationCountry(userId: string, cart: CartEntity | null): Promise<string | null> {
    const address = cart?.deliveryAddressId
      ? await this.deliveryAddresses!.findOwnedOrThrow(userId, cart.deliveryAddressId).catch(() => null)
      : await this.deliveryAddresses!.findDefault(userId);

    return address?.country ?? null;
  }

  // ---- Totals ----

  private async totals(userId: string, lines: DraftLine[], shipping: ShippingDraft[] = []): Promise<CartTotalsDto[]> {
    const priced = lines.filter((line) => line.response.dueNowNet !== null && line.response.currency);

    if (priced.length === 0) {
      return [];
    }

    const taxContext = await this.taxContext.resolveForUser(userId);
    const options = {
      taxTreatment: taxContext.treatment,
      forceChargeNonEuIssuerEuB2b: taxContext.forceChargeNonEuIssuerEuB2b,
    };
    const currencies = [...new Set(priced.map((line) => line.response.currency))];

    return currencies.map((currency) => {
      const group = priced.filter((line) => line.response.currency === currency);
      const charge = shipping.find((draft) => draft.currency === currency);
      const computed = this.taxCalculation.computeLines(
        [
          ...group.map((line) => ({
            description: line.item.id,
            quantity: 1,
            unitPriceNet: roundMoney(Math.max(0, (line.response.dueNowNet ?? 0) - line.response.discountNet)),
            taxCategory: line.taxCategory,
          })),
          ...group
            .filter((line) => line.response.setupNet > 0)
            .map((line) => ({
              description: 'setup',
              quantity: 1,
              unitPriceNet: line.response.setupNet,
              taxCategory: line.taxCategory,
            })),
          // Shipping shares follow the goods' tax categories (as on the invoices).
          ...(charge?.shares ?? []).map((share) => ({
            description: 'shipping',
            quantity: 1,
            unitPriceNet: share.net,
            taxCategory: share.taxCategory,
          })),
        ],
        options,
      );

      group.forEach((line, index) => {
        line.response.taxRate = computed.lines[index]?.taxRate ?? 0;
      });

      return {
        currency,
        subtotalNet: roundMoney(
          group.reduce((sum, line) => sum + (line.response.dueNowNet ?? 0) + line.response.setupNet, 0),
        ),
        discountNet: roundMoney(group.reduce((sum, line) => sum + line.response.discountNet, 0)),
        shippingNet: charge?.net ?? 0,
        shippingFree: charge !== undefined && charge.net === 0 && charge.free,
        taxBreakdown: computed.taxBreakdown.map((row) => ({ taxRate: row.taxRate, taxAmount: row.taxAmount })),
        taxTotal: computed.taxTotal,
        totalGross: computed.totalGross,
        taxNote: taxContext.treatment.invoiceNote || null,
      };
    });
  }
}
