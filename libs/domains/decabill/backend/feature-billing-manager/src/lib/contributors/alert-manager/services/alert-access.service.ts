import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type { SubscriptionAddonEntity } from '../../../entities/subscription-addon.entity';
import { ProvisioningStatus, type SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import type { SubscriptionEntity } from '../../../entities/subscription.entity';
import { SubscriptionAddonsRepository } from '../../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../../repositories/subscriptions.repository';
import { AddonOfferingService } from '../../../services/addon-offering.service';
import { SUSPENDED_SERVICE_MESSAGE } from '../../../services/service-suspension.service';
import { serviceDefaultName } from '../../../utils/service-name.utils';
import { isLiveAccessibleSubscriptionStatus } from '../../../utils/subscription-live-access.utils';
import { ALERT_MODULE_KEY } from '../constants/alert-manager.constants';
import { AlertServicesRepository } from '../repositories/alert-services.repository';

/** Who calls: the owning customer (`userId`) or an admin; `actorUserId` is recorded. */
export interface AlertActor {
  userId?: string;
  asAdmin?: boolean;
  actorUserId?: string;
}

export interface AlertServiceContext {
  subscription: SubscriptionEntity;
  item: SubscriptionItemEntity;
  ownerUserId: string;
  serviceName: string;
  /** Active add-ons of the service. */
  addons: SubscriptionAddonEntity[];
}

const NOT_ENABLED = 'Alerts are not enabled for this service';

/** Access checks of the Alerts add-on. */
@Injectable()
export class AlertAccessService {
  constructor(
    private readonly subscriptions: SubscriptionsRepository,
    private readonly items: SubscriptionItemsRepository,
    private readonly addons: SubscriptionAddonsRepository,
    private readonly offering: AddonOfferingService,
    private readonly services: AlertServicesRepository,
  ) {}

  /** Channels and presets can be prepared for an add-on the customer can get (403 `ADDON_NOT_OFFERED`). */
  async assertAvailable(actor: AlertActor): Promise<void> {
    if (actor.asAdmin !== true) await this.offering.assertAvailable(actor.userId ?? '', ALERT_MODULE_KEY);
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
    const item = await this.items.findByIdWithRelations(itemId);

    if (!item) throw new NotFoundException(NOT_ENABLED);

    const context = await this.assertService(item.subscriptionId, itemId, actor, options);

    if (options.ownerUserId && context.ownerUserId !== options.ownerUserId) throw new NotFoundException(NOT_ENABLED);

    return context;
  }

  /** Null when the service is gone, not provisioned or without the active add-on. Used by jobs as well. */
  async find(subscriptionId: string, itemId: string): Promise<AlertServiceContext | null> {
    const subscription = await this.subscriptions.findById(subscriptionId);

    if (!subscription || !isLiveAccessibleSubscriptionStatus(subscription.status)) return null;

    const item = await this.items.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item || item.provisioningStatus !== ProvisioningStatus.ACTIVE || !item.providerReference?.trim()) return null;

    const addons = await this.activeAddons(subscriptionId);

    if (!addons.some(({ addon }) => addon?.implementationType === 'module' && addon.moduleKey === ALERT_MODULE_KEY)) {
      return null;
    }

    return {
      subscription,
      item,
      ownerUserId: subscription.userId,
      serviceName: alertServiceName(item, subscription, await this.services.findPlanName(subscription.planId)),
      addons,
    };
  }

  async activeAddons(subscriptionId: string): Promise<SubscriptionAddonEntity[]> {
    return (await this.addons.findActiveBySubscriptionId(subscriptionId)).filter(
      (row) => row.status === 'active' && row.addon,
    );
  }

  /** Usable services of a customer with the active add-on. */
  async servicesOf(userId: string): Promise<SubscriptionItemEntity[]> {
    return await this.items.findLiveProvisionedWithActiveModule(userId, ALERT_MODULE_KEY);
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
}

/** Alias, else plan name or domain, else what identifies the service. */
export function alertServiceName(
  item: SubscriptionItemEntity,
  subscription?: Pick<SubscriptionEntity, 'number' | 'plan'> | null,
  planName?: string | null,
): string {
  const source = subscription ?? item.subscription;

  return (
    item.displayName?.trim() ||
    serviceDefaultName(item, planName ?? source?.plan?.name) ||
    item.hostname?.trim() ||
    source?.number ||
    item.id
  ).slice(0, 255);
}

/** Client error with a code the console localizes. */
export function alertConflict(code: string, message: string): ConflictException {
  return new ConflictException({ statusCode: 409, error: 'Conflict', code, message });
}
