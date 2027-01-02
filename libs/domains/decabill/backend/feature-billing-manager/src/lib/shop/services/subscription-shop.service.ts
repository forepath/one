import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { Inject, ConflictException, Injectable, Logger, Optional } from '@nestjs/common';

import type { ServicePlanEntity } from '../../entities/service-plan.entity';
import type { SubscriptionEntity } from '../../entities/subscription.entity';
import { InventoryWithdrawalRequestKind } from '../../inventory/constants/inventory.constants';
import { InventoryLendingsRepository } from '../../inventory/repositories/inventory-lendings.repository';
import { InventoryWithdrawalRequestsService } from '../../inventory/services/inventory-withdrawal-requests.service';
import { inventoryToday } from '../../inventory/utils/inventory-query.utils';
import { SubscriptionShippingService } from '../../shipping/services/subscription-shipping.service';
import { UNCONFIRMED_ORDERS_MAX_PER_USER, type DeliveryAddressSnapshot } from '../constants/shop.constants';
import { ArticleOrdersRepository } from '../repositories/article-orders.repository';

import { DeliveryAddressesService } from './delivery-addresses.service';
import { InventoryReservationService, type ArticleDemand, type ArticleShortage } from './inventory-reservation.service';
import { planShipsGoods } from './shop-catalog.service';

/**
 * Shop side of subscriptions whose plan hands out articles: delivery address and stock gate at order time, the
 * one-time / lending requests on activation, and releasing reservations / making lendings due when they end.
 */
@Injectable()
export class SubscriptionShopService {
  private readonly logger = new Logger(SubscriptionShopService.name);

  constructor(
    private readonly reservations: InventoryReservationService,
    private readonly deliveryAddresses: DeliveryAddressesService,
    private readonly withdrawalRequests: InventoryWithdrawalRequestsService,
    private readonly lendingsRepository: InventoryLendingsRepository,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
    private readonly articleOrders: ArticleOrdersRepository,
    @Optional() private readonly shipping?: SubscriptionShippingService,
  ) {}

  /** Caps unconfirmed orders per customer (they reserve stock); throws 409 at the limit. */
  async assertMayAwaitConfirmation(userId: string): Promise<void> {
    if ((await this.articleOrders.countUnconfirmedOrders(userId)) >= UNCONFIRMED_ORDERS_MAX_PER_USER) {
      throw new ConflictException(
        `At most ${UNCONFIRMED_ORDERS_MAX_PER_USER} orders may wait for confirmation at a time`,
      );
    }
  }

  shipsGoods(plan: Pick<ServicePlanEntity, 'inventoryArticles'>): boolean {
    return planShipsGoods(plan);
  }

  /** Customer order: the chosen (or default) delivery address; throws 400 when the customer has none. */
  async resolveDeliveryAddress(userId: string, addressId?: string | null): Promise<DeliveryAddressSnapshot> {
    return await this.deliveryAddresses.resolveForOrder(userId, addressId);
  }

  /** Customer order: throws when the plan's goods cannot be shipped to the address (shipping zones). */
  async assertShippable(
    userId: string,
    plan: Pick<ServicePlanEntity, 'inventoryArticles'>,
    deliveryAddress: DeliveryAddressSnapshot,
  ): Promise<void> {
    await this.shipping?.assertShippable(userId, plan, deliveryAddress.country);
  }

  /** Admin-driven flows (offers, backorders): the default address, or null without failing. */
  async defaultDeliveryAddress(userId: string): Promise<DeliveryAddressSnapshot | null> {
    return await this.deliveryAddresses.defaultSnapshot(userId);
  }

  /** Every article the plan hands out on activation / with its first period. */
  demandsOf(plan: Pick<ServicePlanEntity, 'inventoryArticles'>): ArticleDemand[] {
    return (plan.inventoryArticles ?? [])
      .filter((entry) => entry.articleId && Number(entry.quantity) > 0)
      .map((entry) => ({ articleId: entry.articleId, quantity: Number(entry.quantity) }));
  }

  async shortages(plan: Pick<ServicePlanEntity, 'inventoryArticles'>): Promise<ArticleShortage[]> {
    return await this.reservations.shortages(this.demandsOf(plan));
  }

  async withReservationLock<T>(fn: () => Promise<T>): Promise<T> {
    return await this.reservations.withReservationLock(fn);
  }

  /**
   * The subscription is active (ordered, confirmed or fulfilled from a backorder): raise once / lending requests and
   * charge shipping once (next invoice).
   */
  async onActivated(
    subscription: Pick<SubscriptionEntity, 'id' | 'number' | 'userId' | 'deliveryAddress' | 'currency'>,
    plan: Pick<ServicePlanEntity, 'inventoryArticles' | 'name'>,
  ): Promise<void> {
    if (!planShipsGoods(plan)) {
      return;
    }

    await this.withdrawalRequests.raiseForSubscriptionActivation(subscription, plan);
    await this.shipping?.chargeOnce(subscription, plan);
  }

  /**
   * The subscription ended: open lendings of it become due today and pending lending requests are cancelled. Pending
   * withdrawals are paid goods (period invoices, one-time charges) and still ship, unless nothing was kept or paid
   * (`releaseAll`: statutory withdrawal, unconfirmed cancel/decline, failed fulfilment). Never throws.
   */
  async onEnded(
    subscription: Pick<SubscriptionEntity, 'id' | 'userId'>,
    options: { releaseAll?: boolean } = {},
  ): Promise<void> {
    try {
      await this.withdrawalRequests.cancelPendingFor(
        { subscriptionId: subscription.id },
        'Subscription ended',
        options.releaseAll ? undefined : InventoryWithdrawalRequestKind.LENDING,
      );

      const due = await this.lendingsRepository.markDueForSubscription(subscription.id, inventoryToday());

      if (due.length > 0) {
        await this.auditLog.log({
          process: 'inventory.lending.return_due',
          level: 'info',
          message: `${due.length} lending(s) of an ended subscription are due for return`,
          userId: subscription.userId,
          context: { subscriptionId: subscription.id, lendingIds: due },
        });
      }
    } catch (error) {
      this.logger.error(
        `Releasing the inventory of subscription ${subscription.id} failed: ${(error as Error).message}`,
        (error as Error).stack,
      );
    }
  }
}
