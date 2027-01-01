import type { UserInfoFromRequest } from '@forepath/decabill/backend/util-billing-access';
import { assertPatScopes } from '@forepath/identity/backend';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';

import { PROMOTION_INVALID_CODE_MESSAGE } from '../../constants/promotion.constants';
import { DunningOrderGateService } from '../../dunning/services/dunning-order-gate.service';
import { SubscriptionStatus } from '../../entities/subscription.entity';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { CustomerProfilesService } from '../../services/customer-profiles.service';
import { CustomerReferencesService } from '../../services/customer-references.service';
import { PromotionValidationService } from '../../services/promotion-validation.service';
import { SubscriptionBackorderedException } from '../../services/subscription-backordered.exception';
import { SubscriptionService } from '../../services/subscription.service';
import { ArticleOrderStatus, UNCONFIRMED_ORDERS_MAX_PER_USER } from '../../shop/constants/shop.constants';
import { ArticleOrdersRepository } from '../../shop/repositories/article-orders.repository';
import { ArticleOrdersService } from '../../shop/services/article-orders.service';
import { DeliveryAddressesService } from '../../shop/services/delivery-addresses.service';
import {
  type CustomerReferenceSnapshot,
  EMPTY_CUSTOMER_REFERENCES,
  pickCustomerReferences,
  toCustomerReferencesPayload,
} from '../../utils/customer-reference.utils';
import { assertDomainOrderConfirmed } from '../../utils/domain-plan.utils';
import { CartItemKind, CheckoutComponentKind, CheckoutComponentStatus } from '../constants/cart.constants';
import type {
  CartResponseDto,
  CheckoutCartDto,
  CheckoutComponentResultDto,
  CheckoutResponseDto,
} from '../dto/cart.dto';
import type { CartItemEntity } from '../entities/cart-item.entity';
import type { CheckoutComponentRecord } from '../entities/checkout.entity';
import { CartsRepository } from '../repositories/carts.repository';
import { customerMessage } from '../utils/customer-message.util';

import { CartPricingService } from './cart-pricing.service';
import { CartService } from './cart.service';

type ComponentResult = CheckoutComponentResultDto;

/**
 * Checkout of the customer's cart: one legal acceptance for everything, then one article order for every article
 * line and one subscription per plan line, created by the regular order services (same checks, numbers, webhooks,
 * e-mails, confirmation and backorder handling as single orders).
 *
 * - Pre-checks run before anything is written: the cart is unchanged (revision), dunning gate, complete billing
 *   profile, every line orderable (live preview), the delivery address, and the cap of orders waiting for
 *   confirmation counting every new component.
 * - Fixed backorder rule (no customer option): short goods / provider capacity become a backorder where the product
 *   allows it, also for races after the pre-checks. Components that still fail stay in the cart with the error.
 * - Partial success: placed and backordered components leave the cart; failed ones stay. A promotion code that can
 *   no longer be redeemed (limit reached in the meantime) does not fail the component: it is placed without it.
 * - One checkout per customer at a time (session advisory lock); a second one gets 409 instead of waiting.
 */
@Injectable()
export class CheckoutService {
  private readonly logger = new Logger(CheckoutService.name);

  constructor(
    private readonly carts: CartsRepository,
    private readonly cartService: CartService,
    private readonly pricing: CartPricingService,
    private readonly dunningOrderGate: DunningOrderGateService,
    private readonly customerProfiles: CustomerProfilesService,
    private readonly deliveryAddresses: DeliveryAddressesService,
    private readonly articleOrders: ArticleOrdersService,
    private readonly articleOrdersRepository: ArticleOrdersRepository,
    private readonly subscriptionService: SubscriptionService,
    private readonly promotionValidation: PromotionValidationService,
    private readonly notifications: BillingNotificationPublisher,
    private readonly auditLog: BillingAuditLogService,
    @Optional() private readonly customerReferences?: CustomerReferencesService,
  ) {}

  /**
   * @param caller The authenticated caller: tokens need the order scopes of what the cart holds when it is ordered
   *   (checked on the lines read under the checkout claim, so lines added meanwhile cannot slip past the check).
   */
  async checkout(userId: string, dto: CheckoutCartDto, caller?: UserInfoFromRequest): Promise<CheckoutResponseDto> {
    if (dto.acceptLegal !== true) {
      throw new BadRequestException('The terms and the privacy policy must be accepted');
    }

    return await this.withCheckoutClaim(userId, async () => {
      const legalAcceptedAt = new Date();
      const cart = await this.carts.findByUser(userId);
      const items = cart?.items ?? [];

      if (!cart || items.length === 0) {
        throw new BadRequestException('The cart is empty');
      }

      if (cart.revision !== dto.revision) {
        throw new ConflictException('The cart changed in the meantime: review it and order again');
      }

      if (caller) {
        assertPatScopes(
          caller,
          ...(items.some((item) => item.kind === CartItemKind.ARTICLE) ? ['orders:write'] : []),
          ...(items.some((item) => item.kind === CartItemKind.PLAN) ? ['subscriptions:write'] : []),
        );
      }

      // The cart's references (else the standing order reference) go to every order of the checkout.
      const references = pickCustomerReferences(cart);

      await this.customerReferences?.assertOrderReferenceForCustomer(userId, references);

      const preview = await this.precheck(userId, items, cart.deliveryAddressId ?? null);

      if (preview.items.some((line) => line.plan?.serviceKind === 'domain')) {
        assertDomainOrderConfirmed(dto.confirmDomainOrder);
      }

      const lostCodes = await this.unredeemableCodes(userId, items);
      const components: ComponentResult[] = [];
      const articleItems = items.filter((item) => item.kind === CartItemKind.ARTICLE);

      // Every placed component leaves the cart right away: a failure later never orders it a second time.
      if (articleItems.length > 0) {
        components.push(
          await this.removePlaced(userId, await this.placeArticles(userId, articleItems, cart, lostCodes)),
        );
      }

      for (const item of items.filter((candidate) => candidate.kind === CartItemKind.PLAN)) {
        components.push(
          await this.removePlaced(
            userId,
            await this.placePlan(userId, item, cart.deliveryAddressId ?? null, lostCodes, references),
          ),
        );
      }

      const record = await this.carts.createCheckout({
        userId,
        cartRevision: dto.revision,
        legalAcceptedAt,
        termsUrl: dto.termsUrl ?? null,
        privacyUrl: dto.privacyUrl ?? null,
        articleOrderId: components.find((c) => c.articleOrderId)?.articleOrderId ?? null,
        subscriptionIds: components.map((c) => c.subscriptionId).filter((id): id is string => !!id),
        components: components.map(toRecord),
      });

      await this.auditLog.log({
        process: 'checkout.completed',
        level: 'info',
        message: `Checkout of ${items.length} cart line(s): ${summarize(components)}`,
        userId,
        context: {
          checkoutId: record.id,
          components: components.map(toRecord),
          estimatedTotals: preview.totals,
          customerReferences: toCustomerReferencesPayload(references),
        },
      });

      try {
        await this.customerReferences?.registerSnapshot(userId, references, { userId, isAdmin: false });
      } catch (error) {
        this.logger.warn(`Registering the checkout references failed for ${userId}: ${(error as Error).message}`);
      }

      this.notifications.publish(
        'checkout.completed',
        {
          checkoutId: record.id,
          userId,
          articleOrderId: record.articleOrderId ?? null,
          subscriptionIds: record.subscriptionIds,
          components: components.map((component) => ({
            kind: component.kind,
            status: component.status,
            articleOrderId: component.articleOrderId,
            subscriptionId: component.subscriptionId,
            promotionLost: component.promotionLost,
          })),
          createdAt: record.createdAt.toISOString(),
        },
        userId,
      );

      return { checkoutId: record.id, components, cart: await this.cartService.get(userId) };
    });
  }

  // ---- Pre-checks ----

  private async precheck(
    userId: string,
    items: CartItemEntity[],
    deliveryAddressId: string | null,
  ): Promise<CartResponseDto> {
    await this.dunningOrderGate.assertCustomerMayOrder(userId);

    if (!this.customerProfiles.isProfileComplete(await this.customerProfiles.getByUserId(userId))) {
      throw new BadRequestException('A complete billing profile is required to order');
    }

    const preview = await this.pricing.build(userId, await this.carts.findByUser(userId));
    const blocked = preview.items.filter((line) => line.state === 'unavailable');

    if (blocked.length > 0) {
      throw new ConflictException(
        `${blocked.length} cart line(s) cannot be ordered: change or remove them first (${blocked
          .map((line) => line.issue)
          .filter(Boolean)
          .join('; ')})`,
      );
    }

    if (preview.requiresDeliveryAddress) {
      await this.deliveryAddresses.resolveForOrder(userId, deliveryAddressId);
    }

    // Every new component that will wait for an administrator counts against the cap at once.
    const byId = new Map(preview.items.map((line) => [line.id, line]));
    const articleNeedsConfirmation = items.some(
      (item) => item.kind === CartItemKind.ARTICLE && byId.get(item.id)?.article?.needsConfirmation,
    );
    const plansNeedingConfirmation = items.filter(
      (item) => item.kind === CartItemKind.PLAN && byId.get(item.id)?.plan?.needsConfirmation,
    ).length;
    const waiting = (articleNeedsConfirmation ? 1 : 0) + plansNeedingConfirmation;

    if (
      waiting > 0 &&
      (await this.articleOrdersRepository.countUnconfirmedOrders(userId)) + waiting > UNCONFIRMED_ORDERS_MAX_PER_USER
    ) {
      throw new ConflictException(
        `At most ${UNCONFIRMED_ORDERS_MAX_PER_USER} orders may wait for confirmation at a time`,
      );
    }

    return preview;
  }

  /** Codes of the cart that can no longer be redeemed for their lines (placed without them). */
  private async unredeemableCodes(userId: string, items: CartItemEntity[]): Promise<Set<string>> {
    const lost = new Set<string>();
    const codes = [...new Set(items.map((item) => item.promotionCode).filter((code): code is string => !!code))];

    for (const code of codes) {
      const lines = items.filter((item) => item.promotionCode === code);

      try {
        await this.promotionValidation.validateForCart(
          userId,
          code,
          lines.map((item) =>
            item.kind === CartItemKind.PLAN
              ? { key: item.id, planId: item.planId! }
              : { key: item.id, articleId: item.articleId! },
          ),
        );
      } catch {
        lost.add(code);
      }
    }

    return lost;
  }

  // ---- Components ----

  private async placeArticles(
    userId: string,
    items: CartItemEntity[],
    cart: { deliveryAddressId?: string | null; customerNote?: string | null } & CustomerReferenceSnapshot,
    lostCodes: Set<string>,
  ): Promise<ComponentResult> {
    const cartItemIds = items.map((item) => item.id);
    const codes = [...new Set(items.map((item) => item.promotionCode).filter((code): code is string => !!code))];
    const promotions = codes
      .filter((code) => !lostCodes.has(code))
      .map((code) => ({
        code,
        articleIds: items.filter((item) => item.promotionCode === code).map((item) => item.articleId!),
      }));

    try {
      const { order, lostPromotionCodes } = await this.articleOrders.placeWithPromotions(
        userId,
        {
          lines: items.map((item) => ({ articleId: item.articleId!, quantity: Number(item.quantity) })),
          deliveryAddressId: cart.deliveryAddressId ?? null,
          // Fixed rule: short articles that allow backorders are backordered.
          autoBackorder: true,
          customerNote: cart.customerNote ?? null,
          customerReferences: toCustomerReferencesPayload(cart) ?? undefined,
        },
        promotions,
      );
      const lost = codes.some((code) => lostCodes.has(code)) || lostPromotionCodes.length > 0;

      return {
        ...emptyResult(CheckoutComponentKind.ARTICLE_ORDER, cartItemIds),
        status: articleOrderStatus(order.status),
        articleOrderId: order.id,
        articleOrderNumber: order.orderNumber,
        promotionCode: codes.join(', ') || null,
        promotionLost: lost,
        error: order.status === ArticleOrderStatus.BACKORDERED ? (order.backorderReason ?? null) : null,
      };
    } catch (error) {
      this.logger.warn(`Checkout article order failed for ${userId}: ${(error as Error).message}`);

      return {
        ...emptyResult(CheckoutComponentKind.ARTICLE_ORDER, cartItemIds),
        status: CheckoutComponentStatus.FAILED,
        error: customerMessage(error),
      };
    }
  }

  private async placePlan(
    userId: string,
    item: CartItemEntity,
    deliveryAddressId: string | null,
    lostCodes: Set<string>,
    references?: CustomerReferenceSnapshot,
  ): Promise<ComponentResult> {
    const result = emptyResult(CheckoutComponentKind.SUBSCRIPTION, [item.id]);
    const code = item.promotionCode && !lostCodes.has(item.promotionCode) ? item.promotionCode : undefined;
    const create = (promotionCode?: string) =>
      this.subscriptionService.createSubscription(
        userId,
        item.planId!,
        item.requestedConfig ?? undefined,
        // Fixed rule: missing stock / provider capacity becomes a backorder where the plan allows it.
        true,
        promotionCode,
        undefined,
        item.addonIds ?? [],
        item.addonConfigs ?? undefined,
        deliveryAddressId,
        references,
      );

    result.promotionCode = item.promotionCode ?? null;
    result.promotionLost = !!item.promotionCode && !code;

    try {
      let subscription;

      try {
        subscription = await create(code);
      } catch (error) {
        // The code was redeemed up to its limit in the meantime: order without it (the subscription was rolled back).
        if (code && error instanceof BadRequestException && isPromotionError(error)) {
          result.promotionLost = true;
          subscription = await create(undefined);
        } else {
          throw error;
        }
      }

      return {
        ...result,
        status:
          subscription.status === SubscriptionStatus.PENDING_CONFIRMATION
            ? CheckoutComponentStatus.AWAITING_CONFIRMATION
            : CheckoutComponentStatus.PLACED,
        subscriptionId: subscription.id,
        subscriptionNumber: subscription.number ?? null,
      };
    } catch (error) {
      if (error instanceof SubscriptionBackorderedException) {
        return { ...result, status: CheckoutComponentStatus.BACKORDERED, error: error.message };
      }

      this.logger.warn(`Checkout plan line ${item.id} failed for ${userId}: ${(error as Error).message}`);

      return { ...result, status: CheckoutComponentStatus.FAILED, error: customerMessage(error) };
    }
  }

  /**
   * Removes the lines of a placed or backordered component from the cart (in its own transaction, while the
   * checkout claim keeps other changes out). The note belonged to the article order: it is not carried over.
   */
  private async removePlaced(userId: string, component: ComponentResult): Promise<ComponentResult> {
    if (component.status === CheckoutComponentStatus.FAILED) {
      return component;
    }

    const ids = new Set(component.cartItemIds);

    try {
      await this.cartService.mutate(
        userId,
        async (manager, locked) => {
          await this.carts.deleteItems(
            manager,
            locked.id,
            (locked.items ?? []).filter((item) => ids.has(item.id)).map((item) => item.id),
          );

          if (component.kind === CheckoutComponentKind.ARTICLE_ORDER) {
            await this.carts.updateCart(manager, locked.id, { customerNote: null });
          }

          // The references belong to this checkout: cleared once nothing is left in the cart.
          if ((locked.items ?? []).every((item) => ids.has(item.id))) {
            await this.carts.updateCart(manager, locked.id, EMPTY_CUSTOMER_REFERENCES);
          }
        },
        { duringCheckout: true },
      );
    } catch (error) {
      this.logger.error(`Removing placed cart lines failed for ${userId}: ${(error as Error).message}`);
    }

    return component;
  }

  // ---- Claim ----

  /**
   * One checkout per customer at a time: the cart row is claimed (`checkout_started_at`) instead of holding a
   * database session, so parallel checkouts never tie up pooled connections. A second checkout (double submit, other
   * tab) gets 409 right away; cart changes wait for the end (409 meanwhile). A claim left behind by a crashed process
   * expires after `CART_CHECKOUT_CLAIM_TTL_MINUTES`.
   */
  private async withCheckoutClaim<T>(userId: string, fn: () => Promise<T>): Promise<T> {
    const claim = await this.carts.claimCheckout(userId);

    if (claim === 'missing') {
      throw new BadRequestException('The cart is empty');
    }

    if (claim === 'busy') {
      throw new ConflictException('A checkout of this cart is already running');
    }

    try {
      return await fn();
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      this.logger.error(`Checkout failed: ${(error as Error).message}`, (error as Error).stack);

      throw new ServiceUnavailableException('The checkout could not be completed: try again');
    } finally {
      await this.carts.releaseCheckout(userId).catch((error: Error) => {
        this.logger.error(`Releasing the checkout claim failed: ${error.message}`);
      });
    }
  }
}

function emptyResult(kind: CheckoutComponentKind, cartItemIds: string[]): ComponentResult {
  return {
    kind,
    status: CheckoutComponentStatus.FAILED,
    cartItemIds,
    articleOrderId: null,
    articleOrderNumber: null,
    subscriptionId: null,
    subscriptionNumber: null,
    promotionCode: null,
    promotionLost: false,
    error: null,
  };
}

function articleOrderStatus(status: string): CheckoutComponentStatus {
  switch (status) {
    case ArticleOrderStatus.PENDING_CONFIRMATION:
      return CheckoutComponentStatus.AWAITING_CONFIRMATION;
    case ArticleOrderStatus.BACKORDERED:
      return CheckoutComponentStatus.BACKORDERED;
    default:
      return CheckoutComponentStatus.PLACED;
  }
}

/** Promotion errors of a redemption (the generic code message, or a currency mismatch of the code). */
function isPromotionError(error: BadRequestException): boolean {
  const message = error.message ?? '';

  return message === PROMOTION_INVALID_CODE_MESSAGE || message.startsWith('This promotion was checked in');
}

function toRecord(component: ComponentResult): CheckoutComponentRecord {
  return {
    kind: component.kind,
    status: component.status,
    cartItemIds: component.cartItemIds,
    articleOrderId: component.articleOrderId,
    subscriptionId: component.subscriptionId,
    promotionCode: component.promotionCode,
    promotionLost: component.promotionLost,
    error: component.error,
  };
}

function summarize(components: ComponentResult[]): string {
  const counts = new Map<string, number>();

  for (const component of components) {
    counts.set(component.status, (counts.get(component.status) ?? 0) + 1);
  }

  return [...counts.entries()].map(([status, count]) => `${count} ${status}`).join(', ');
}
