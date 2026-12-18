import { BadRequestException, Injectable } from '@nestjs/common';

import { PROMOTION_INVALID_CODE_MESSAGE } from '../../constants/promotion.constants';
import { BillingIntervalType, type ServicePlanEntity } from '../../entities/service-plan.entity';
import { SubscriptionOrderPreparationService } from '../../offers/services/subscription-order-preparation.service';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';
import { CustomerProfilesService } from '../../services/customer-profiles.service';
import { PromotionValidationService } from '../../services/promotion-validation.service';
import { ShopStockStatus } from '../../shop/constants/shop.constants';
import { CustomerDeliveryAddressesRepository } from '../../shop/repositories/customer-delivery-addresses.repository';
import { InventoryReservationService } from '../../shop/services/inventory-reservation.service';
import { planGoodsBackorderable, planShipsGoods, ShopCatalogService } from '../../shop/services/shop-catalog.service';
import { assertShopQuantity } from '../../shop/utils/shop-quantity.util';
import { customerReferencesFromPayload, EMPTY_CUSTOMER_REFERENCES } from '../../utils/customer-reference.utils';
import { CART_MAX_LINES, CART_MAX_PLAN_LINES, CartItemKind } from '../constants/cart.constants';
import type {
  AddCartItemDto,
  ApplyCartPromotionCodeDto,
  ApplyCartPromotionCodeResponseDto,
  CartResponseDto,
  CartSummaryDto,
  UpdateCartDto,
  UpdateCartItemDto,
} from '../dto/cart.dto';
import type { CartItemEntity } from '../entities/cart-item.entity';
import { CartsRepository } from '../repositories/carts.repository';
import {
  containsCartSecretPlaceholder,
  restoreCartAddonConfigs,
  restoreCartRequestedConfig,
} from '../utils/cart-config-secrets.util';

import { CartPricingService } from './cart-pricing.service';
import { CartRealtimeService } from './cart-realtime.service';

const toMilli = (value: number | string) => Math.round(Number(value) * 1000);

/**
 * The customer's shopping cart: lines are validated when they are added or changed (articles: sellable, quantity
 * rules; plans: the same checks as an order, incl. add-ons and configuration), priced live on every read and never
 * hold prices. The cart is always the caller's own (resolved from the token's user).
 */
@Injectable()
export class CartService {
  constructor(
    private readonly carts: CartsRepository,
    private readonly pricing: CartPricingService,
    private readonly realtime: CartRealtimeService,
    private readonly catalog: ShopCatalogService,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly orderPreparation: SubscriptionOrderPreparationService,
    private readonly customerProfiles: CustomerProfilesService,
    private readonly deliveryAddresses: CustomerDeliveryAddressesRepository,
    private readonly promotionValidation: PromotionValidationService,
    private readonly reservations: InventoryReservationService,
  ) {}

  async get(userId: string): Promise<CartResponseDto> {
    return await this.pricing.build(userId, await this.carts.findByUser(userId));
  }

  async summary(userId: string): Promise<CartSummaryDto> {
    return await this.carts.summary(userId);
  }

  async addItem(userId: string, dto: AddCartItemDto): Promise<CartResponseDto> {
    if (dto.kind === CartItemKind.PLAN) {
      const config = await this.validatePlanLine(userId, dto.planId!, {
        addonIds: dto.addonIds ?? [],
        addonConfigs: restoreCartAddonConfigs(dto.addonConfigs, {}),
        requestedConfig: restoreCartRequestedConfig(dto.requestedConfig, {}),
      });

      await this.mutate(userId, async (manager, cart) => {
        const items = cart.items ?? [];

        assertRoom(items, CartItemKind.PLAN);
        await this.carts.saveItem(manager, {
          cartId: cart.id,
          position: nextPosition(items),
          kind: CartItemKind.PLAN,
          planId: dto.planId!,
          ...config,
        });
      });

      return await this.get(userId);
    }

    const { articles } = await this.catalog.sellableArticles(userId, [dto.articleId!]);
    const entry = articles.get(dto.articleId!);

    if (!entry) {
      throw new BadRequestException('This article is not available in the shop');
    }

    await this.mutate(userId, async (manager, cart) => {
      const items = cart.items ?? [];
      const existing = items.find((item) => item.kind === CartItemKind.ARTICLE && item.articleId === dto.articleId);
      // Adding an article that is in the cart already adds to its line.
      const quantity = (toMilli(existing?.quantity ?? 0) + toMilli(dto.quantity!)) / 1000;

      assertShopQuantity(entry.article, quantity);
      await this.assertArticleStock(dto.articleId!, quantity);

      if (existing) {
        await this.carts.saveItem(manager, { id: existing.id, quantity: String(quantity) });

        return;
      }

      assertRoom(items, CartItemKind.ARTICLE);
      await this.carts.saveItem(manager, {
        cartId: cart.id,
        position: nextPosition(items),
        kind: CartItemKind.ARTICLE,
        articleId: dto.articleId!,
        quantity: String(quantity),
        addonIds: [],
      });
    });

    return await this.get(userId);
  }

  async updateItem(userId: string, itemId: string, dto: UpdateCartItemDto): Promise<CartResponseDto> {
    const item = this.carts.ownedItemOrThrow((await this.carts.findByUser(userId)) ?? { items: [] }, itemId);

    if (item.kind === CartItemKind.ARTICLE) {
      if (dto.quantity === undefined) {
        throw new BadRequestException('quantity is required for article lines');
      }

      const { articles } = await this.catalog.sellableArticles(userId, [item.articleId!]);
      const entry = articles.get(item.articleId!);

      if (entry) {
        assertShopQuantity(entry.article, dto.quantity);
      }

      // Lowering the quantity is always possible (also when stock fell below the line's quantity meanwhile).
      if (dto.quantity > Number(item.quantity)) {
        await this.assertArticleStock(item.articleId!, dto.quantity);
      }

      await this.mutate(userId, async (manager, cart) => {
        const owned = this.carts.ownedItemOrThrow(cart, itemId);

        await this.carts.saveItem(manager, { id: owned.id, quantity: String(dto.quantity) });
      });

      return await this.get(userId);
    }

    // Plans: the configuration is replaced; secret placeholders keep the stored values (same path only).
    const config = await this.validatePlanLine(userId, item.planId!, {
      addonIds: dto.addonIds ?? item.addonIds ?? [],
      addonConfigs: restoreCartAddonConfigs(dto.addonConfigs ?? item.addonConfigs ?? {}, item.addonConfigs),
      requestedConfig: restoreCartRequestedConfig(
        dto.requestedConfig ?? item.requestedConfig ?? {},
        item.requestedConfig,
      ),
    });

    await this.mutate(userId, async (manager, cart) => {
      const owned = this.carts.ownedItemOrThrow(cart, itemId);

      await this.carts.saveItem(manager, { id: owned.id, ...config });
    });

    return await this.get(userId);
  }

  async removeItem(userId: string, itemId: string): Promise<CartResponseDto> {
    await this.mutate(userId, async (manager, cart) => {
      const owned = this.carts.ownedItemOrThrow(cart, itemId);

      await this.carts.deleteItems(manager, cart.id, [owned.id]);
    });

    return await this.get(userId);
  }

  async clear(userId: string): Promise<CartResponseDto> {
    await this.mutate(userId, async (manager, cart) => {
      await this.carts.deleteItems(
        manager,
        cart.id,
        (cart.items ?? []).map((item) => item.id),
      );
      await this.carts.updateCart(manager, cart.id, { customerNote: null, ...EMPTY_CUSTOMER_REFERENCES });
    });

    return await this.get(userId);
  }

  async update(userId: string, dto: UpdateCartDto): Promise<CartResponseDto> {
    if (dto.deliveryAddressId) {
      // Ownership: another customer's address is "not found".
      await this.deliveryAddresses.findOwnedOrThrow(userId, dto.deliveryAddressId);
    }

    await this.mutate(userId, async (manager, cart) => {
      await this.carts.updateCart(manager, cart.id, {
        ...(dto.deliveryAddressId !== undefined ? { deliveryAddressId: dto.deliveryAddressId } : {}),
        ...(dto.customerNote !== undefined ? { customerNote: dto.customerNote } : {}),
        ...(dto.customerReferences !== undefined ? customerReferencesFromPayload(dto.customerReferences) : {}),
      });
    });

    return await this.get(userId);
  }

  /**
   * Assigns a promotion code to every line it is eligible for (one code per line). Lines that carry another code
   * are conflicts: without a resolution nothing changes; `keep_existing` assigns the free lines only, `replace` all.
   * The promotion's usage limits cap how many components get it: every plan line is one redemption, all article
   * lines together are one (one article order); lines beyond the limit are reported in `limitedItemIds`.
   */
  async applyPromotionCode(userId: string, dto: ApplyCartPromotionCodeDto): Promise<ApplyCartPromotionCodeResponseDto> {
    const current = await this.carts.findByUser(userId);
    const items = current?.items ?? [];

    if (items.length === 0) {
      throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
    }

    const { promotion, eligibleKeys, remainingRedemptions } = await this.promotionValidation.validateForCart(
      userId,
      dto.code,
      items.map((item) =>
        item.kind === CartItemKind.PLAN
          ? { key: item.id, planId: item.planId! }
          : { key: item.id, articleId: item.articleId! },
      ),
    );
    const eligible = items.filter((item) => eligibleKeys.includes(item.id));
    const conflicts = eligible
      .filter((item) => item.promotionCode && item.promotionCode !== promotion.code)
      .map((item) => ({ itemId: item.id, currentCode: item.promotionCode! }));

    if (conflicts.length > 0 && !dto.conflictResolution) {
      return {
        applied: false,
        code: promotion.code,
        appliedItemIds: [],
        conflicts,
        limitedItemIds: [],
        cart: await this.pricing.build(userId, current),
      };
    }

    const conflicting = new Set(conflicts.map((conflict) => conflict.itemId));
    const candidates = eligible.filter((item) => dto.conflictResolution === 'replace' || !conflicting.has(item.id));
    const { assigned, limited } = allocateRedemptions(candidates, remainingRedemptions);
    // Lines beyond the limit that carried this code lose it (the code is assigned from scratch).
    const dropped = limited.filter((item) => item.promotionCode === promotion.code);

    if (assigned.length > 0 || dropped.length > 0) {
      await this.mutate(userId, async (manager, cart) => {
        for (const item of assigned) {
          const owned = this.carts.ownedItemOrThrow(cart, item.id);

          await this.carts.saveItem(manager, { id: owned.id, promotionCode: promotion.code });
        }

        for (const item of dropped) {
          const owned = this.carts.ownedItemOrThrow(cart, item.id);

          await this.carts.saveItem(manager, { id: owned.id, promotionCode: null });
        }
      });
    }

    return {
      applied: assigned.length > 0,
      code: promotion.code,
      appliedItemIds: assigned.map((item) => item.id),
      conflicts: dto.conflictResolution ? [] : conflicts,
      limitedItemIds: limited.map((item) => item.id),
      cart: await this.get(userId),
    };
  }

  async removePromotionCode(userId: string, itemId: string): Promise<CartResponseDto> {
    await this.mutate(userId, async (manager, cart) => {
      const owned = this.carts.ownedItemOrThrow(cart, itemId);

      await this.carts.saveItem(manager, { id: owned.id, promotionCode: null });
    });

    return await this.get(userId);
  }

  /** Runs a mutation of the caller's cart and pushes the new revision to the caller's sockets. */
  async mutate(
    userId: string,
    fn: Parameters<CartsRepository['mutate']>[1],
    options?: Parameters<CartsRepository['mutate']>[2],
  ): Promise<void> {
    await this.carts.mutate(userId, fn, options);
    this.realtime.emitCartUpdated(userId, await this.carts.summary(userId));
  }

  /**
   * A plan line as an order would check it: the plan is orderable, one-time plans have no add-ons and, once the
   * billing profile is complete, the full order preparation (add-ons, configuration, provider) runs. Capacity of the
   * provider is not required (an unavailable configuration becomes a backorder at checkout).
   */
  /**
   * The quantity can be delivered: in stock or, for articles that allow backorders, as a backorder (the cart shows
   * it). Same rule as the cart lines and the checkout; the message names no stock levels.
   */
  private async assertArticleStock(articleId: string, quantity: number): Promise<void> {
    const positions = await this.reservations.positions([articleId]);

    if (this.reservations.stockStatus(positions.get(articleId), quantity) === ShopStockStatus.OUT_OF_STOCK) {
      throw new BadRequestException('Not enough stock for this quantity');
    }
  }

  /** The goods of a plan can be delivered (in stock, or short and the plan can be backordered), as the order wizard checks. */
  private async assertPlanGoodsStock(plan: ServicePlanEntity): Promise<void> {
    if (!planShipsGoods(plan)) {
      return;
    }

    const status = await this.reservations.combinedStockStatus(
      (plan.inventoryArticles ?? [])
        .filter((entry) => entry.articleId && Number(entry.quantity) > 0)
        .map((entry) => ({ articleId: entry.articleId, quantity: Number(entry.quantity) })),
    );

    if (status === ShopStockStatus.OUT_OF_STOCK) {
      throw new BadRequestException('The articles of this plan are out of stock');
    }

    if (status === ShopStockStatus.BACKORDER && !planGoodsBackorderable(plan)) {
      throw new BadRequestException('The articles of this plan are not in stock');
    }
  }

  private async validatePlanLine(
    userId: string,
    planId: string,
    config: Pick<CartItemEntity, 'addonIds'> & {
      addonConfigs: Record<string, Record<string, string>>;
      requestedConfig: Record<string, unknown>;
    },
  ): Promise<Pick<CartItemEntity, 'addonIds' | 'addonConfigs' | 'requestedConfig'>> {
    const plan = await this.servicePlansRepository.findById(planId);

    if (!plan || !plan.isActive) {
      throw new BadRequestException('This plan is no longer available for ordering');
    }

    if (plan.billingIntervalType === BillingIntervalType.ONCE && config.addonIds.length > 0) {
      throw new BadRequestException('One-time plans cannot be ordered with add-ons');
    }

    await this.assertPlanGoodsStock(plan);

    if (containsCartSecretPlaceholder(config.requestedConfig) || containsCartSecretPlaceholder(config.addonConfigs)) {
      throw new BadRequestException('The configuration is incomplete');
    }

    if (this.customerProfiles.isProfileComplete(await this.customerProfiles.getByUserId(userId))) {
      await this.orderPreparation.prepareForUser(
        userId,
        {
          planId,
          requestedConfig: config.requestedConfig,
          addonIds: config.addonIds,
          addonConfigs: config.addonConfigs,
        },
        { throwOnUnavailable: false },
      );
    }

    return {
      addonIds: config.addonIds,
      addonConfigs: Object.keys(config.addonConfigs).length > 0 ? config.addonConfigs : null,
      requestedConfig: config.requestedConfig,
    };
  }
}

function nextPosition(items: CartItemEntity[]): number {
  return items.reduce((max, item) => Math.max(max, item.position), -1) + 1;
}

function assertRoom(items: CartItemEntity[], kind: CartItemKind): void {
  if (items.length >= CART_MAX_LINES) {
    throw new BadRequestException(`A cart holds at most ${CART_MAX_LINES} lines`);
  }

  if (
    kind === CartItemKind.PLAN &&
    items.filter((item) => item.kind === CartItemKind.PLAN).length >= CART_MAX_PLAN_LINES
  ) {
    throw new BadRequestException(`A cart holds at most ${CART_MAX_PLAN_LINES} plans`);
  }
}

/**
 * Lines (cart order) that fit into the promotion's remaining redemptions: each plan line takes one, all article lines
 * share one (they become one article order). `null`: unlimited.
 */
export function allocateRedemptions(
  candidates: CartItemEntity[],
  remaining: number | null,
): { assigned: CartItemEntity[]; limited: CartItemEntity[] } {
  if (remaining === null) {
    return { assigned: candidates, limited: [] };
  }

  const assigned: CartItemEntity[] = [];
  const limited: CartItemEntity[] = [];
  let used = 0;
  let articleSlot = false;

  for (const item of [...candidates].sort((a, b) => a.position - b.position)) {
    if (item.kind === CartItemKind.ARTICLE && articleSlot) {
      assigned.push(item);
      continue;
    }

    if (used < remaining) {
      used += 1;
      articleSlot = articleSlot || item.kind === CartItemKind.ARTICLE;
      assigned.push(item);
    } else {
      limited.push(item);
    }
  }

  return { assigned, limited };
}
