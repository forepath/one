import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';

import type { CustomerReferenceSnapshot } from '../../utils/customer-reference.utils';
import { CART_CHECKOUT_CLAIM_TTL_MINUTES } from '../constants/cart.constants';
import { CartItemEntity } from '../entities/cart-item.entity';
import { CartEntity } from '../entities/cart.entity';
import { CheckoutEntity } from '../entities/checkout.entity';

/**
 * Carts are always resolved by the token's user and the request tenant: another customer's cart or line is reported
 * as missing (no existence leak). Mutations run in {@link mutate}: the cart row is locked, changed and its revision
 * increased in one transaction.
 */
@Injectable()
export class CartsRepository {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(CartEntity) private readonly carts: Repository<CartEntity>,
    @InjectRepository(CartItemEntity) private readonly items: Repository<CartItemEntity>,
    @InjectRepository(CheckoutEntity) private readonly checkouts: Repository<CheckoutEntity>,
  ) {}

  /** The customer's cart with its lines (by position), or null if the customer never used the cart. */
  async findByUser(userId: string): Promise<CartEntity | null> {
    const cart = await this.carts.findOne({ where: { tenantId: getRequiredTenantId(), userId } });

    if (!cart) {
      return null;
    }

    cart.items = await this.items.find({ where: { cartId: cart.id }, order: { position: 'ASC', createdAt: 'ASC' } });

    return cart;
  }

  async summary(userId: string): Promise<{ revision: number; count: number }> {
    const rows: Array<{ revision: number; count: string }> = await this.dataSource.query(
      `SELECT c.revision AS revision, COUNT(i.id) AS count
         FROM billing_carts c
         LEFT JOIN billing_cart_items i ON i.cart_id = c.id
        WHERE c.tenant_id = $1 AND c.user_id = $2
        GROUP BY c.id`,
      [getRequiredTenantId(), userId],
    );
    const row = rows[0];

    return row ? { revision: Number(row.revision), count: Number(row.count) } : { revision: 0, count: 0 };
  }

  /**
   * Runs `fn` on the customer's cart (created on first use) inside a transaction holding the cart row lock; the
   * revision is increased when `fn` resolves (also when it changed nothing: the caller decides whether to call).
   */
  async mutate<T>(
    userId: string,
    fn: (manager: EntityManager, cart: CartEntity) => Promise<T>,
    options: { duringCheckout?: boolean } = {},
  ): Promise<T> {
    const tenantId = getRequiredTenantId();

    return await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `INSERT INTO billing_carts (tenant_id, user_id) VALUES ($1, $2) ON CONFLICT ON CONSTRAINT uq_billing_carts_tenant_user DO NOTHING`,
        [tenantId, userId],
      );

      const cart = await manager
        .getRepository(CartEntity)
        .createQueryBuilder('cart')
        .setLock('pessimistic_write')
        .where('cart.tenant_id = :tenantId AND cart.user_id = :userId', { tenantId, userId })
        .getOneOrFail();

      // The running checkout orders the lines as they were: changes would be lost (or ordered half-way).
      if (!options.duringCheckout && isClaimed(cart.checkoutStartedAt)) {
        throw new ConflictException('The cart is being ordered right now: try again in a moment');
      }

      cart.items = await manager
        .getRepository(CartItemEntity)
        .find({ where: { cartId: cart.id }, order: { position: 'ASC', createdAt: 'ASC' } });

      const result = await fn(manager, cart);

      await manager.getRepository(CartEntity).update({ id: cart.id }, { revision: () => 'revision + 1' } as never);

      return result;
    });
  }

  /** A line of the given cart (ownership through the cart); 404 otherwise. */
  ownedItemOrThrow(cart: Pick<CartEntity, 'items'>, itemId: string): CartItemEntity {
    const item = (cart.items ?? []).find((candidate) => candidate.id === itemId);

    if (!item) {
      throw new NotFoundException('Cart item not found');
    }

    return item;
  }

  async saveItem(manager: EntityManager, item: Partial<CartItemEntity>): Promise<CartItemEntity> {
    return await manager.getRepository(CartItemEntity).save(item);
  }

  async deleteItems(manager: EntityManager, cartId: string, itemIds: string[]): Promise<void> {
    if (itemIds.length === 0) {
      return;
    }

    await manager.getRepository(CartItemEntity).delete({ cartId, id: In(itemIds) });
  }

  async updateCart(
    manager: EntityManager,
    cartId: string,
    patch: Partial<Pick<CartEntity, 'deliveryAddressId' | 'customerNote'>> & CustomerReferenceSnapshot,
  ): Promise<void> {
    if (Object.keys(patch).length > 0) {
      await manager.getRepository(CartEntity).update({ id: cartId }, patch);
    }
  }

  /**
   * Claims the customer's cart for a checkout: `claimed`, `busy` (another checkout runs) or `missing` (no cart).
   * Atomic in one statement; an expired claim (crashed process) can be taken over.
   */
  async claimCheckout(userId: string): Promise<'claimed' | 'busy' | 'missing'> {
    const tenantId = getRequiredTenantId();
    const [rows] = (await this.dataSource.query(
      `UPDATE billing_carts SET checkout_started_at = now()
        WHERE tenant_id = $1 AND user_id = $2
          AND (checkout_started_at IS NULL OR checkout_started_at < now() - make_interval(mins => $3))
        RETURNING id`,
      [tenantId, userId, CART_CHECKOUT_CLAIM_TTL_MINUTES],
    )) as [Array<{ id: string }>, number];

    if (rows.length > 0) {
      return 'claimed';
    }

    return (await this.carts.exists({ where: { tenantId, userId } })) ? 'busy' : 'missing';
  }

  async releaseCheckout(userId: string): Promise<void> {
    await this.carts.update({ tenantId: getRequiredTenantId(), userId }, { checkoutStartedAt: null });
  }

  async createCheckout(row: Partial<CheckoutEntity>): Promise<CheckoutEntity> {
    return await this.checkouts.save(this.checkouts.create({ ...row, tenantId: getRequiredTenantId() }));
  }

  async updateCheckout(id: string, patch: Partial<CheckoutEntity>): Promise<void> {
    await this.checkouts.update({ id, tenantId: getRequiredTenantId() }, patch as never);
  }
}

function isClaimed(startedAt: Date | null | undefined): boolean {
  return !!startedAt && Date.now() - new Date(startedAt).getTime() < CART_CHECKOUT_CLAIM_TTL_MINUTES * 60_000;
}
