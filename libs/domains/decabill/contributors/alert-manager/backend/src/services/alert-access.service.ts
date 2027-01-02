import {
  ADDON_OFFERS,
  type AddonOffersApi,
  isLiveAccessibleSubscriptionStatus,
  PLANS,
  type PlansApi,
  type ServiceRecord,
  SERVICES,
  type ServicesApi,
  SUBSCRIPTION_ADDONS,
  type SubscriptionAddonRecord,
  type SubscriptionAddonsApi,
  SUBSCRIPTIONS,
  type SubscriptionsApi,
  SUSPENDED_SERVICE_MESSAGE,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { ALERT_MODULE_KEY } from '../constants/alert-manager.constants';
import type { AlertActor, AlertServiceContext } from '../types/alert-access.types';
import { alertServiceName } from '../utils/alert-service-name.utils';

const NOT_ENABLED = 'Alerts are not enabled for this service';

/** Access checks of the Alerts add-on. */
@Injectable()
export class AlertAccessService {
  constructor(
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly addons: SubscriptionAddonsApi,
    @Inject(ADDON_OFFERS) private readonly offers: AddonOffersApi,
    @Inject(PLANS) private readonly plans: PlansApi,
  ) {}

  /** Channels and presets can be prepared for an add-on the customer can get (403 `ADDON_NOT_OFFERED`). */
  async assertAvailable(actor: AlertActor): Promise<void> {
    if (actor.asAdmin !== true) await this.offers.assertAvailable(actor.userId ?? '', ALERT_MODULE_KEY);
  }

  /** The caller's service (admins: any) with the active add-on; changes are refused while it is suspended. */
  async assertService(
    subscriptionId: string,
    itemId: string,
    actor: AlertActor,
    options: { change?: boolean } = {},
  ): Promise<AlertServiceContext> {
    const context = await this.find(subscriptionId, itemId);

    if (!context || (actor.asAdmin !== true && (!actor.userId || context.ownerUserId !== actor.userId))) {
      throw new NotFoundException(NOT_ENABLED);
    }

    if (context.item.suspendedAt && (options.change || actor.asAdmin !== true)) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }

    return context;
  }

  /** Same by item id only; the owner is always compared when one is given (presets reach only their owner's servers). */
  async assertItem(
    itemId: string,
    actor: AlertActor,
    options: { change?: boolean; ownerUserId?: string | null } = {},
  ): Promise<AlertServiceContext> {
    const item = await this.services.findByIdWithRelations(itemId);

    if (!item) throw new NotFoundException(NOT_ENABLED);

    const context = await this.assertService(item.subscriptionId, itemId, actor, options);

    if (options.ownerUserId && context.ownerUserId !== options.ownerUserId) throw new NotFoundException(NOT_ENABLED);

    return context;
  }

  /** Null when the service is gone, not provisioned or without the active add-on. Used by jobs as well. */
  async find(subscriptionId: string, itemId: string): Promise<AlertServiceContext | null> {
    const subscription = await this.subscriptions.findById(subscriptionId);

    if (!subscription || !isLiveAccessibleSubscriptionStatus(subscription.status)) return null;

    const item = await this.services.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item || item.provisioningStatus !== 'active' || !item.providerReference?.trim()) return null;

    const addons = await this.activeAddons(subscriptionId);

    if (!addons.some(({ addon }) => addon?.implementationType === 'module' && addon.moduleKey === ALERT_MODULE_KEY)) {
      return null;
    }

    return {
      subscription,
      item,
      ownerUserId: subscription.userId,
      serviceName: alertServiceName(item, subscription, await this.findPlanName(subscription.planId)),
      addons,
    };
  }

  async activeAddons(subscriptionId: string): Promise<SubscriptionAddonRecord[]> {
    return (await this.addons.findActiveBySubscriptionId(subscriptionId)).filter(
      (row) => row.status === 'active' && row.addon,
    );
  }

  /** Usable services of a customer with the active add-on. */
  async servicesOf(userId: string): Promise<ServiceRecord[]> {
    return await this.services.findLiveProvisionedWithActiveModule(userId, ALERT_MODULE_KEY);
  }

  /** Usable services of all customers with the active add-on, without suspended ones. */
  async runningServices(): Promise<ServiceRecord[]> {
    return await this.services.findAllRunningWithActiveModule(ALERT_MODULE_KEY);
  }

  /** The suspended services among these. */
  async suspendedAmong(itemIds: readonly string[]): Promise<Set<string>> {
    const items = itemIds.length > 0 ? await this.services.findByIdsWithSubscription([...new Set(itemIds)]) : [];

    return new Set(items.flatMap(({ id, suspendedAt }) => (suspendedAt ? [id] : [])));
  }

  /** The customer a customer-level request is about: the caller, or the one an admin names. */
  ownerOf(actor: AlertActor, requestedUserId?: string): string {
    if (actor.asAdmin !== true) {
      if (!actor.userId) throw new BadRequestException('User not authenticated');

      return actor.userId;
    }

    if (!requestedUserId) throw new BadRequestException('userId is required');

    return requestedUserId;
  }

  /** Admins prepare something only for a customer with a service that has the add-on. */
  async assertCustomer(actor: AlertActor, userId: string): Promise<void> {
    if (actor.asAdmin && (await this.servicesOf(userId)).length === 0) {
      throw new BadRequestException('This customer has no service with alerts');
    }
  }

  /** The name survives a plan that is gone. */
  private async findPlanName(planId: string): Promise<string | null> {
    try {
      return (await this.plans.findByIdOrThrow(planId)).name;
    } catch (error) {
      if (error instanceof NotFoundException) return null;

      throw error;
    }
  }
}
