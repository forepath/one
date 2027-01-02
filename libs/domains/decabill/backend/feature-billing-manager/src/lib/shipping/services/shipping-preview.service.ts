import { CUSTOMER_CURRENCIES, type CustomerCurrenciesApi } from '@decabill/profiles-api';
import { Inject, BadRequestException, Injectable } from '@nestjs/common';

import { CartItemKind } from '../../cart/constants/cart.constants';
import { CartsRepository } from '../../cart/repositories/carts.repository';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';
import { CustomerDeliveryAddressesRepository } from '../../shop/repositories/customer-delivery-addresses.repository';
import { ShopCatalogService } from '../../shop/services/shop-catalog.service';
import type { ShippingPreviewDto, ShippingPreviewQueryDto } from '../dto/shipping.dto';
import { goodsWeightKg } from '../utils/shipping-split.util';

import { ShippingQuoteService, type ShippingQuote } from './shipping-quote.service';
import { SubscriptionShippingService } from './subscription-shipping.service';

const roundMoney = (value: number) => Math.round(value * 100) / 100;

/**
 * Shipping as the order flow shows it before anything is ordered (customer's own data only): to the cart's delivery
 * address (else the default one), in the customer's currency. Articles are quoted together with the goods already in
 * the cart (they become one goods order); a plan on its own (it ships separately). Nothing is stored.
 */
@Injectable()
export class ShippingPreviewService {
  constructor(
    private readonly quotes: ShippingQuoteService,
    private readonly subscriptionShipping: SubscriptionShippingService,
    private readonly catalog: ShopCatalogService,
    private readonly carts: CartsRepository,
    private readonly deliveryAddresses: CustomerDeliveryAddressesRepository,
    private readonly servicePlans: ServicePlansRepository,
    @Inject(CUSTOMER_CURRENCIES) private readonly customerCurrency: CustomerCurrenciesApi,
  ) {}

  async preview(userId: string, query: ShippingPreviewQueryDto): Promise<ShippingPreviewDto> {
    if (query.planId && query.articleId) {
      throw new BadRequestException('Preview either an article or a plan');
    }

    const cart = await this.carts.findByUser(userId);
    const address = cart?.deliveryAddressId
      ? await this.deliveryAddresses.findOwnedOrThrow(userId, cart.deliveryAddressId).catch(() => null)
      : await this.deliveryAddresses.findDefault(userId);
    const currency = await this.customerCurrency.resolve(userId);
    const country = address?.country ?? null;

    if (query.planId) {
      const plan = await this.servicePlans.findById(query.planId);

      if (!plan || !plan.isActive) {
        throw new BadRequestException('This plan is not available for ordering');
      }

      if (!country) {
        return this.noAddress(currency);
      }

      return await this.toPreview(
        await this.subscriptionShipping.quoteForPlan(plan, currency, country),
        currency,
        country,
        false,
      );
    }

    // The cart's goods plus the previewed article (its quantity replaces nothing: adding adds to the cart line).
    const demand = new Map<string, number>();

    for (const item of cart?.items ?? []) {
      if (item.kind === CartItemKind.ARTICLE && item.articleId) {
        demand.set(item.articleId, (demand.get(item.articleId) ?? 0) + Number(item.quantity));
      }
    }

    const includesCart = demand.size > 0;

    if (query.articleId) {
      demand.set(query.articleId, (demand.get(query.articleId) ?? 0) + Math.max(0, Number(query.quantity ?? 1)));
    }

    if (!country) {
      return this.noAddress(currency);
    }

    const { articles } = await this.catalog.sellableArticles(userId, [...demand.keys()]);
    const lines = [...demand.entries()]
      .map(([articleId, quantity]) => ({ entry: articles.get(articleId), quantity }))
      .filter((line) => line.entry !== undefined);
    const quote = await this.quotes.quote({
      currency,
      country,
      weightKg: goodsWeightKg(
        lines.map((line) => ({ weightKg: line.entry!.article.weightKg, quantity: line.quantity })),
      ),
      goodsNet: lines.reduce((sum, line) => sum + line.entry!.unitPriceNet * line.quantity, 0),
    });
    const goodsNet = roundMoney(lines.reduce((sum, line) => sum + line.entry!.unitPriceNet * line.quantity, 0));
    const preview = await this.toPreview(quote, currency, country, includesCart);

    return {
      ...preview,
      missingForFreeNet:
        preview.freeFromNet !== null && preview.status === 'charged'
          ? roundMoney(Math.max(0, preview.freeFromNet - goodsNet))
          : null,
    };
  }

  private async toPreview(
    quote: ShippingQuote,
    currency: string,
    country: string,
    includesCart: boolean,
  ): Promise<ShippingPreviewDto> {
    const terms = await this.quotes.termsOf(quote.zoneId, currency);

    return {
      status: quote.status,
      net: quote.net,
      currency,
      country,
      zoneName: quote.zoneName,
      freeFromNet: terms.freeFromNet,
      fromNet: terms.fromNet,
      missingForFreeNet: null,
      includesCart,
      ...(quote.status === 'unavailable' ? { reason: quote.reason, message: quote.message } : {}),
    };
  }

  private noAddress(currency: string): ShippingPreviewDto {
    return {
      status: 'no_address',
      net: 0,
      currency,
      country: null,
      zoneName: null,
      freeFromNet: null,
      fromNet: null,
      missingForFreeNet: null,
      includesCart: false,
    };
  }
}
